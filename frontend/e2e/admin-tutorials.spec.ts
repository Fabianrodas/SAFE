import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_TUTORIAL_ADMIN_EMAIL
const password = process.env.SAFE_E2E_TUTORIAL_ADMIN_PASSWORD
const secret = process.env.SAFE_E2E_TUTORIAL_ADMIN_TOTP_SECRET
const tutorialTitle = process.env.SAFE_E2E_ADMIN_TUTORIAL_TITLE

function base32Bytes(value: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let accumulator = 0
  const bytes: number[] = []
  for (const character of value.replace(/=+$/g, '').toUpperCase()) {
    const digit = alphabet.indexOf(character)
    if (digit < 0) throw new Error('Clave MFA Base32 no válida.')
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

function currentTotp(value: string, step: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', base32Bytes(value)).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const code = ((digest[offset]! & 0x7f) << 24)
    | (digest[offset + 1]! << 16)
    | (digest[offset + 2]! << 8)
    | digest[offset + 3]!
  return String(code % 1_000_000).padStart(6, '0')
}

async function nextTotpStep(previousStep: number): Promise<number> {
  const stepNow = () => Math.floor(Date.now() / 30_000)
  while (stepNow() <= previousStep) await new Promise((resolve) => setTimeout(resolve, 100))
  return stepNow()
}

test('Admin tutorial catalog persists safely and keeps email templates read-only', async ({ page }) => {
  test.skip(!email || !password || !secret || !tutorialTitle, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(120_000)

  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const catalogStatuses: number[] = []
  const writeStatuses: number[] = []
  let failCatalogReadsUntilRetry = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    const pathname = new URL(response.url()).pathname
    if (pathname === '/api/v1/admin/tutorials' && response.request().method() === 'GET') {
      catalogStatuses.push(response.status())
    }
    if (pathname.startsWith('/api/v1/admin/tutorials/') && response.request().method() === 'PUT') {
      writeStatuses.push(response.status())
    }
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/admin/tutorials', async (route) => {
    if (failCatalogReadsUntilRetry && route.request().method() === 'GET') {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'TEMPORARY_UNAVAILABLE', message: 'Biblioteca temporalmente no disponible.' } }),
      })
      return
    }
    await route.continue()
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const challenge = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await challenge).status()).toBe(403)
  await expect(page.locator('#login-mfa-code')).toBeVisible()
  const loginStep = await nextTotpStep(Math.floor(Date.now() / 30_000))
  await page.locator('#login-mfa-code').fill(currentTotp(secret!, loginStep))
  const login = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)

  const failedLoad = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/tutorials')
      && response.request().method() === 'GET',
  )
  await page.goto('/app/tutoriales')
  expect((await failedLoad).status()).toBe(503)
  await expect(page.getByRole('alert')).toContainText('Biblioteca temporalmente no disponible.')
  await expect(page.getByRole('button', { name: 'Subir tutorial' })).toBeDisabled()
  await expect(page.getByText('Cómo registrar tu carga financiera', { exact: true })).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  expect(catalogStatuses.some((status) => status === 503)).toBe(true)
  failCatalogReadsUntilRetry = false

  const retried = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/tutorials')
      && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  const catalogResponse = await retried
  expect(catalogResponse.status()).toBe(200)
  const initialCatalog = await catalogResponse.json() as {
    tutorials: Array<{ id: string; titulo: string; estado: string }>
  }
  const fixture = initialCatalog.tutorials.find((tutorial) => tutorial.titulo === tutorialTitle)
  expect(fixture?.estado).toBe('BORRADOR')

  const fixtureRow = page.getByRole('row').filter({ hasText: tutorialTitle! })
  await expect(fixtureRow).toHaveCount(1)
  await fixtureRow.getByRole('button', { name: `Editar tutorial ${tutorialTitle}` }).click()
  const editDialog = page.getByRole('dialog')
  await editDialog.getByLabel('Estado', { exact: true }).selectOption('PUBLICADO')
  const mutationStep = await nextTotpStep(loginStep)
  await editDialog.getByLabel('Código de autenticación').fill(currentTotp(secret!, mutationStep))
  const updateResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/admin/tutorials/${fixture!.id}`)
      && response.request().method() === 'PUT',
  )
  const refreshedAfterUpdate = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/tutorials')
      && response.request().method() === 'GET',
  )
  await editDialog.getByRole('button', { name: 'Guardar tutorial' }).click()
  const updated = await updateResponse
  expect(updated.status()).toBe(200)
  const updatePayload = await updated.json() as { estado: string; published_at: string | null }
  expect(updatePayload.estado).toBe('PUBLICADO')
  expect(updatePayload.published_at).toBeTruthy()
  expect((await refreshedAfterUpdate).status()).toBe(200)
  await expect(page.getByRole('row').filter({ hasText: tutorialTitle! })).toContainText(/publicado/i)

  const refreshedPage = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/tutorials')
      && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await refreshedPage).status()).toBe(200)
  await expect(page.getByRole('row').filter({ hasText: tutorialTitle! })).toContainText(/publicado/i)

  await page.getByRole('row').filter({ hasText: tutorialTitle! })
    .getByRole('button', { name: `Editar tutorial ${tutorialTitle}` }).click()
  const validationDialog = page.getByRole('dialog')
  await validationDialog.getByLabel('Código de autenticación').fill('123456')
  await validationDialog.getByLabel('Enlace HTTPS del video').fill('https://１２７.０.０.１/private.mp4')
  await validationDialog.getByRole('button', { name: 'Guardar tutorial' }).click()
  await expect(validationDialog.getByRole('alert')).toContainText('Usa un enlace HTTPS público válido.')
  await validationDialog.getByLabel('Enlace HTTPS del video').fill('http://media.example.test/insecure.mp4')
  await validationDialog.getByRole('button', { name: 'Guardar tutorial' }).click()
  await expect(validationDialog.getByRole('alert')).toContainText('Usa un enlace HTTPS público válido.')
  expect(writeStatuses).toEqual([200])
  await validationDialog.getByRole('button', { name: 'Cancelar' }).click()

  await page.goto('/app/admin/alertas-contenido')
  // Las comunicaciones ya se gestionan con datos reales; las plantillas de correo siguen de referencia.
  await expect(page.getByRole('button', { name: 'Nueva comunicación' })).toBeVisible()
  await page.getByRole('tab', { name: /Plantillas/ }).click()
  await expect(page.getByText(/solo lectura/i)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nueva plantilla' })).toHaveCount(0)
  const lastFailedCatalogRead = catalogStatuses.lastIndexOf(503)
  expect(lastFailedCatalogRead).toBeGreaterThanOrEqual(0)
  expect(catalogStatuses.slice(lastFailedCatalogRead + 1).every((status) => status === 200)).toBe(true)
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
