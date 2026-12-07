import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD
const notificationId = process.env.SAFE_E2E_NOTIFICATION_ID

test('collaborator notification settings and inbox persist through API and refresh', async ({ page }) => {
  test.skip(!email || !password || !notificationId, 'run backend/tests/e2e/run_collaborator_browser.py')

  const pageErrors: string[] = []
  let failPreferenceReadsUntilRetry = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/collaborators/me/notification-preferences', async (route) => {
    if (route.request().method() === 'GET' && failPreferenceReadsUntilRetry) {
      await route.fulfill({
        status: 503,
        json: { error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Preferencias temporalmente no disponibles.' } },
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

  await page.goto('/app/configuracion')
  await expect(page.getByRole('alert')).toContainText('Preferencias temporalmente no disponibles.')
  await expect(page.getByRole('switch', { name: 'Correo: Nuevas solicitudes de citas' })).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  failPreferenceReadsUntilRetry = false
  const preferencesRetry = page.waitForResponse(
    (response) => response.url().endsWith('/notification-preferences') && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  expect((await preferencesRetry).status()).toBe(200)

  const emailPreference = page.getByRole('switch', { name: 'Correo: Nuevas solicitudes de citas' })
  await expect(emailPreference).toHaveAttribute('aria-checked', 'true')
  const emailPatch = page.waitForResponse(
    (response) => response.url().endsWith('/notification-preferences/NEW_REQUEST') && response.request().method() === 'PATCH',
  )
  await emailPreference.click()
  expect((await emailPatch).status()).toBe(200)
  await expect(emailPreference).toHaveAttribute('aria-checked', 'false')

  const frequency = page.getByRole('combobox', { name: 'Frecuencia: Nuevas solicitudes de citas' })
  await frequency.click()
  const frequencyPatch = page.waitForResponse(
    (response) => response.url().endsWith('/notification-preferences/NEW_REQUEST') && response.request().method() === 'PATCH',
  )
  await page.getByRole('option', { name: 'Semanal' }).click()
  expect((await frequencyPatch).status()).toBe(200)
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Correo: Nuevas solicitudes de citas' }))
    .toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('combobox', { name: 'Frecuencia: Nuevas solicitudes de citas' }))
    .toContainText('Semanal')

  const inbox = page.waitForResponse(
    (response) => response.url().endsWith('/collaborators/me/notifications') && response.request().method() === 'GET',
  )
  await page.goto('/app/notificaciones')
  expect((await inbox).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Notificaciones' })).toBeVisible()
  await expect(page.getByText('E2E solicitud nueva')).toBeVisible()
  const markRead = page.waitForResponse(
    (response) => response.url().endsWith(`/collaborators/me/notifications/${notificationId}/read`),
  )
  await page.getByRole('button', { name: /Marcar como leída/ }).click()
  expect((await markRead).status()).toBe(200)
  await expect(page.getByRole('button', { name: /Marcar como leída/ })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('E2E solicitud nueva')).toBeVisible()
  await expect(page.getByRole('button', { name: /Marcar como leída/ })).toHaveCount(0)

  expect(pageErrors).toEqual([])
})
