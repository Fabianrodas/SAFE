import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD

test('profile loads from the backend, retries a failed save, and persists after refresh', async ({ page }) => {
  test.skip(!email || !password, 'requires a disposable collaborator in SAFE_TEST_DATABASE_URL')

  const pageErrors: string[] = []
  let profileReads = 0
  let profileWrites = 0
  let failNextWrite = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/collaborators/me/profile')) {
      if (response.request().method() === 'GET') profileReads += 1
      if (response.request().method() === 'PATCH') profileWrites += 1
    }
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const loginResponse = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await loginResponse).status()).toBe(200)

  await page.route('**/api/v1/collaborators/me/profile', async (route) => {
    if (route.request().method() === 'PATCH' && failNextWrite) {
      failNextWrite = false
      await route.fulfill({
        status: 503,
        json: { error: { code: 'PROFILE_TEMPORARILY_UNAVAILABLE', message: 'Fallo recuperable de prueba.' } },
      })
      return
    }
    await route.continue()
  })

  await page.goto('/app/perfil/editar')
  await expect(page.getByRole('heading', { name: 'Editar perfil profesional' })).toBeVisible()
  const names = page.getByLabel('Nombres')
  await expect(names).toHaveValue('Browser Ada')
  await expect(page.getByLabel('Correo electrónico')).toBeDisabled()
  await expect(page.getByText('Archivo privado asociado a tu postulación')).toBeVisible()
  expect(await page.getByText('Foreign Profile').count()).toBe(0)

  await names.fill('Browser Ada Actualizada')
  const firstWrite = page.waitForResponse(
    (response) => response.url().includes('/api/v1/collaborators/me/profile') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  expect((await firstWrite).status()).toBe(503)
  await expect(page.getByRole('alert')).toContainText('No se guardaron los cambios')
  await expect(names).toHaveValue('Browser Ada Actualizada')

  const secondWrite = page.waitForResponse(
    (response) => response.url().includes('/api/v1/collaborators/me/profile') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  expect((await secondWrite).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\/perfil$/)
  await expect(page.getByRole('heading', { name: 'Browser Ada Actualizada Lovelace' })).toBeVisible()
  await expect(page.getByText('Cargada · acceso privado')).toBeVisible()
  expect(await page.locator('a[href*="e2e-only-key"]').count()).toBe(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Browser Ada Actualizada Lovelace' })).toBeVisible()
  expect(profileReads).toBeGreaterThanOrEqual(2)
  expect(profileWrites).toBe(2)
  expect(pageErrors).toEqual([])
})
