import { expect, test } from '@playwright/test'

const token = 'opaque-collaborator-activation-token-0123456789'
const password = 'Reloj-Menta-Cafe-382!'

test('activation link survives refresh, hides its fragment after success and sets the password once', async ({ page }) => {
  let activationRequests = 0
  let activationPayload: unknown
  let activationReferer: string | undefined
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/v1/auth/me') {
      return route.fulfill({
        status: 401,
        json: { error: { code: 'UNAUTHENTICATED', message: 'Inicia sesión.', field_errors: {} } },
      })
    }
    if (path === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'browser-csrf' } })
    }
    if (path === '/api/v1/auth/activate-collaborator') {
      activationRequests += 1
      activationPayload = route.request().postDataJSON()
      activationReferer = route.request().headers().referer
      return route.fulfill({ status: 204 })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'No encontrado.' } } })
  })

  await page.goto(`/activate-account#token=${token}`)
  await expect(page.getByRole('heading', { name: 'Activa tu cuenta de colaborador' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`#token=${token}$`))

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Activa tu cuenta de colaborador' })).toBeVisible()
  await page.getByLabel('Nueva contraseña').fill(password)
  await page.getByLabel('Confirma la contraseña').fill(password)
  await page.getByRole('button', { name: 'Activar cuenta' }).click()

  await expect(page.getByRole('heading', { name: 'Tu cuenta está activa' })).toBeVisible()
  await expect(page).toHaveURL(/\/activate-account$/)
  expect(activationRequests).toBe(1)
  expect(activationPayload).toEqual({ token, password })
  expect(activationReferer).toBeUndefined()
  expect(pageErrors).toEqual([])
})

test('an expired activation remains visible and can be retried without losing the link', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/v1/auth/me') {
      return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: 'Inicia sesión.' } } })
    }
    if (path === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'browser-csrf' } })
    }
    if (path === '/api/v1/auth/activate-collaborator') {
      return route.fulfill({
        status: 400,
        json: {
          error: {
            code: 'COLLABORATOR_ACTIVATION_TOKEN_INVALID',
            message: 'El enlace de activación es inválido, ya se usó o venció.',
            field_errors: {},
          },
        },
      })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'No encontrado.' } } })
  })

  await page.goto(`/activate-account#token=${token}`)
  await page.getByLabel('Nueva contraseña').fill(password)
  await page.getByLabel('Confirma la contraseña').fill(password)
  await page.getByRole('button', { name: 'Activar cuenta' }).click()

  await expect(page.getByRole('alert')).toContainText('venció')
  await expect(page.getByRole('button', { name: 'Activar cuenta' })).toBeEnabled()
  await expect(page).toHaveURL(new RegExp(`#token=${token}$`))
})

test('real backend activation persists the account and does not create a session', async ({ page }) => {
  const realToken = process.env.SAFE_E2E_ACTIVATION_TOKEN
  const realEmail = process.env.SAFE_E2E_ACTIVATION_EMAIL
  test.skip(!realToken || !realEmail, 'run backend/tests/e2e/run_collaborator_browser.py to seed disposable accounts')
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  await page.goto(`/activate-account#token=${realToken}`)
  await page.getByLabel('Nueva contraseña').fill(password)
  await page.getByLabel('Confirma la contraseña').fill(password)
  const activationResponse = page.waitForResponse((response) =>
    response.url().includes('/api/v1/auth/activate-collaborator'),
  )
  await page.getByRole('button', { name: 'Activar cuenta' }).click()
  expect((await activationResponse).status()).toBe(204)
  await expect(page.getByRole('heading', { name: 'Tu cuenta está activa' })).toBeVisible()
  expect(
    await page.evaluate(async () => (await fetch('/api/v1/auth/me', { credentials: 'include' })).status),
  ).toBe(401)

  await page.getByRole('button', { name: 'Ir a iniciar sesión' }).click()
  await page.getByLabel('Correo electrónico').fill(realEmail!)
  await page.locator('#login-password').fill(password)
  const loginResponse = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  const response = await loginResponse
  expect(response.status()).toBe(200)
  expect((await response.json()).user.role).toBe('COLABORADOR')
})
