import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD

test('collaborator dashboard loads private metrics, recovers and stays correct after refresh', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')

  const pageErrors: string[] = []
  const dashboardStatuses: number[] = []
  let failFirstRead = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const loginResponse = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await loginResponse).status()).toBe(200)
  await page.goto('/app/perfil')
  await expect(page.getByRole('heading', { name: 'Browser Ada Lovelace' })).toBeVisible()

  page.on('response', (response) => {
    if (response.url().endsWith('/api/v1/collaborators/me/dashboard')) {
      dashboardStatuses.push(response.status())
    }
  })
  await page.route('**/api/v1/collaborators/me/dashboard**', async (route) => {
    if (route.request().method() === 'GET' && failFirstRead) {
      failFirstRead = false
      await route.fulfill({
        status: 503,
        json: { error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Dashboard temporalmente no disponible.' } },
      })
      return
    }
    await route.continue()
  })

  await page.getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByRole('alert')).toContainText('Dashboard temporalmente no disponible.')
  const retryResponse = page.waitForResponse(
    (response) => response.url().endsWith('/collaborators/me/dashboard')
      && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  expect((await retryResponse).status()).toBe(200)

  await expect(page.getByText('Solicitudes pendientes', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Rendimiento del mes' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Servicios completados' })).toBeVisible()
  await expect(page.getByText('Sin reseñas')).toBeVisible()
  await expect(page.getByText('Sin datos de servicios completados este mes todavía.')).toBeVisible()

  const payload = await page.request.get('/api/v1/collaborators/me/dashboard').then((response) => response.json())
  expect(payload).toHaveProperty('metricas')
  expect(payload.solicitud_reciente).not.toHaveProperty('descripcion')
  expect(payload.solicitud_reciente).not.toHaveProperty('empresa_correo')
  expect(payload.solicitud_reciente).not.toHaveProperty('empresa_telefono')

  const reloadResponse = page.waitForResponse(
    (response) => response.url().endsWith('/collaborators/me/dashboard')
      && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await reloadResponse).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Rendimiento del mes' })).toBeVisible()
  expect(dashboardStatuses).toEqual([503, 200, 200])
  expect(pageErrors).toEqual([])
})
