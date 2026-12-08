import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD
const collaboratorTutorial = process.env.SAFE_E2E_COLLABORATOR_TUTORIAL_TITLE
const sharedTutorial = process.env.SAFE_E2E_SHARED_TUTORIAL_TITLE
const companyTutorial = process.env.SAFE_E2E_COMPANY_TUTORIAL_TITLE
const draftTutorial = process.env.SAFE_E2E_DRAFT_TUTORIAL_TITLE

function base32Bytes(value: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let accumulator = 0
  const bytes: number[] = []
  for (const character of value.replace(/=+$/g, '').toUpperCase()) {
    const digit = alphabet.indexOf(character)
    if (digit < 0) throw new Error('Invalid Base32 secret returned by MFA setup.')
    accumulator = (accumulator << 5) | digit
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((accumulator >> bits) & 0xff)
      accumulator &= (1 << bits) - 1
    }
  }
  return Buffer.from(bytes)
}

function currentTotp(secret: string, stepOffset = 0): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset))
  const digest = createHmac('sha1', base32Bytes(secret)).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const value = (
    ((digest[offset]! & 0x7f) << 24) |
    (digest[offset + 1]! << 16) |
    (digest[offset + 2]! << 8) |
    digest[offset + 3]!
  )
  return String(value % 1_000_000).padStart(6, '0')
}

async function waitForStableTotpWindow(): Promise<void> {
  const remaining = 30_000 - (Date.now() % 30_000)
  if (remaining < 3_000) {
    await new Promise((resolve) => setTimeout(resolve, remaining + 500))
  }
}

test('collaborator tutorials and account preferences integrate with the backend', async ({ page }) => {
  test.skip(
    !email || !password || !collaboratorTutorial || !sharedTutorial || !companyTutorial || !draftTutorial,
    'run backend/tests/e2e/run_collaborator_browser.py to seed disposable records',
  )

  const pageErrors: string[] = []
  const failedApiRequests: string[] = []
  const tutorialStatuses: number[] = []
  let failFirstTutorialRead = true
  page.on('pageerror', (error) => pageErrors.push(`${error.message}\n${error.stack ?? ''}`))
  page.on('requestfailed', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/v1/')) {
      failedApiRequests.push(`${request.method()} ${new URL(request.url()).pathname}: ${request.failure()?.errorText ?? 'unknown'}`)
    }
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === '/api/v1/collaborators/me/tutorials') {
      tutorialStatuses.push(response.status())
    }
  })
  await page.route('**/api/v1/collaborators/me/tutorials', async (route) => {
    if (route.request().method() === 'GET' && failFirstTutorialRead) {
      failFirstTutorialRead = false
      await route.fulfill({
        status: 503,
        json: { error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Tutoriales no disponibles temporalmente.' } },
      })
      return
    }
    await route.continue()
  })

  await page.goto('/login')
  await page.locator('#login-email').fill(email!)
  await page.locator('#login-password').fill(password!)
  const login = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)
  await expect(page).toHaveURL(/\/app(?:\/|$)/)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()

  await page.goto('/app/tutoriales')
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar los tutoriales')
  const retryRead = page.waitForResponse(
    (response) => response.url().endsWith('/collaborators/me/tutorials') && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  expect((await retryRead).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Video tutoriales' })).toBeVisible()

  const search = page.getByRole('searchbox', { name: 'Buscar tutoriales' })
  await search.fill(collaboratorTutorial!)
  const collaboratorCard = page.getByRole('button', { name: new RegExp(collaboratorTutorial!) })
  await expect(collaboratorCard).toContainText('Video no disponible')
  await collaboratorCard.click()
  await expect(page.getByRole('dialog')).toContainText('no tiene un video disponible')
  await page.getByRole('button', { name: 'Cerrar' }).click()

  await search.fill(sharedTutorial!)
  await expect(page.getByRole('button', { name: new RegExp(sharedTutorial!) })).toBeVisible()
  await search.fill(companyTutorial!)
  await expect(page.getByText('No encontramos tutoriales con esos filtros.')).toBeVisible()
  await search.fill(draftTutorial!)
  await expect(page.getByText('No encontramos tutoriales con esos filtros.')).toBeVisible()

  const initialPreferencesResponse = page.waitForResponse(
    (response) => response.url().endsWith('/account/preferences') && response.request().method() === 'GET',
  )
  await page.goto('/app/configuracion')
  const guidedMode = page.getByRole('switch', { name: 'Modo guiado' })
  expect((await initialPreferencesResponse).status()).toBe(200)
  await expect(guidedMode).toBeVisible()
  const initialMode = (await guidedMode.getAttribute('aria-checked')) === 'true'

  const saveMode = async (value: boolean) => {
    const patch = page.waitForResponse((response) => (
      response.url().endsWith('/account/preferences') &&
      response.request().method() === 'PATCH' &&
      JSON.parse(response.request().postData() ?? '{}').modo_guiado === value
    ))
    await guidedMode.click()
    expect((await patch).status()).toBe(200)
    await expect(guidedMode).toHaveAttribute('aria-checked', String(value))
  }

  await saveMode(!initialMode)
  const refreshedPreferences = page.waitForResponse(
    (response) => response.url().endsWith('/account/preferences') && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await refreshedPreferences).status()).toBe(200)
  await expect(page.getByRole('switch', { name: 'Modo guiado' })).toHaveAttribute('aria-checked', String(!initialMode))
  await saveMode(initialMode)

  await page.locator('#cfg-col-pwd-actual').fill('IncorrectCurrentPassword123!')
  await page.locator('#cfg-col-pwd-nueva').fill('NuevaClaveSegura456!')
  await page.locator('#cfg-col-pwd-confirma').fill('NuevaClaveSegura456!')
  const rejectedPassword = page.waitForResponse(
    (response) => response.url().endsWith('/account/password/change') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Cambiar contrase\u00f1a' }).click()
  expect((await rejectedPassword).status()).toBe(401)
  await expect(page.getByRole('alert')).toContainText('La contraseña actual no es correcta.')
  await expect(page).toHaveURL(/\/app\/configuracion$/)

  await page.locator('#collab-mfa-current-password').fill(password!)
  const setupResponse = page.waitForResponse(
    (response) => response.url().endsWith('/account/mfa/setup') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Configurar 2FA' }).click()
  const setup = await setupResponse
  expect(setup.status()).toBe(200)
  const { secret } = await setup.json() as { secret: string; otpauth_uri: string }
  await expect(page.locator('#collab-mfa-enable-code')).toBeVisible()
  await waitForStableTotpWindow()
  await page.locator('#collab-mfa-enable-code').fill(currentTotp(secret, -1))
  const enableResponse = page.waitForResponse(
    (response) => response.url().endsWith('/account/mfa/enable') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Activar y volver a iniciar sesi\u00f3n' }).click()
  expect((await enableResponse).status()).toBe(204)
  await expect(page).toHaveURL(/\/login\?mfa_updated=1$/)

  await page.locator('#login-email').fill(email!)
  await page.locator('#login-password').fill(password!)
  const challengeLogin = page.waitForResponse(
    (response) => response.url().endsWith('/auth/login') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Ingresar' }).click()
  const challenge = await challengeLogin
  expect(challenge.status()).toBe(403)
  await expect(page.locator('#login-mfa-code')).toBeVisible()
  await page.locator('#login-mfa-code').fill(currentTotp(secret))
  const verifiedLogin = page.waitForResponse(
    (response) => response.url().endsWith('/auth/login') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await verifiedLogin).status()).toBe(200)
  await expect(page).toHaveURL(/\/app(?:\/|$)/)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()

  await page.goto('/app/configuracion')
  await expect(page.getByRole('heading', { name: 'Configuración' })).toBeVisible()
  await page.getByRole('button', { name: 'Desactivar 2FA' }).click()
  await page.locator('#collab-mfa-disable-code').fill(currentTotp(secret, 1))
  await page.locator('#collab-mfa-disable-password').fill(password!)
  const disableResponse = page.waitForResponse(
    (response) => response.url().endsWith('/account/mfa') && response.request().method() === 'DELETE',
  )
  await page.getByRole('button', { name: 'Desactivar y volver a iniciar sesi\u00f3n' }).click()
  expect((await disableResponse).status()).toBe(204)
  await expect(page).toHaveURL(/\/login\?mfa_updated=1$/)

  await page.locator('#login-email').fill(email!)
  await page.locator('#login-password').fill(password!)
  const loginWithoutMfa = page.waitForResponse(
    (response) => response.url().endsWith('/auth/login') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await loginWithoutMfa).status()).toBe(200)
  await expect(page.locator('#login-mfa-code')).toHaveCount(0)
  await expect(page).toHaveURL(/\/app(?:\/|$)/)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()

  await page.goto('/app/configuracion')
  await expect(page.getByRole('switch', { name: 'Modo guiado' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Modo guiado' })).toHaveAttribute('aria-checked', String(initialMode))
  expect(tutorialStatuses).toEqual([503, 200])
  expect(pageErrors, failedApiRequests.join('\n')).toEqual([])
})
