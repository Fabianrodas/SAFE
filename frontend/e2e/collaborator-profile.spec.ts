import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD

test('profile loads from the backend, retries a failed save, and persists after refresh', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py to seed disposable accounts')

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
  await expect(page.getByText('Hoja de vida recibida en tu postulación')).toBeVisible()
  await expect(page.getByText('Foreign Profile')).toHaveCount(0)

  await names.fill('Browser Ada Actualizada')
  await page.getByLabel('Número de licencia').fill('PRIVATE-E2E-LICENSE')
  await page.getByLabel('Entidad emisora').fill('PRIVATE-E2E-ISSUER')
  await page.getByRole('combobox', { name: 'Agregar especialidad' }).click()
  await page.getByRole('option', { name: 'Tributario', exact: true }).click()
  const specialty = page.getByRole('listitem').filter({ has: page.getByText('Tributario', { exact: true }) })
  await specialty.getByRole('spinbutton').fill('7')
  await specialty.getByRole('button', { name: 'Marcar como principal' }).click()
  const firstWrite = page.waitForResponse(
    (response) => response.url().includes('/api/v1/collaborators/me/profile') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  expect((await firstWrite).status()).toBe(503)
  await expect(page.getByRole('alert')).toContainText('No se guardaron los cambios')
  await expect(names).toHaveValue('Browser Ada Actualizada')
  await expect(specialty.getByRole('spinbutton')).toHaveValue('7')

  const secondWrite = page.waitForResponse(
    (response) => response.url().includes('/api/v1/collaborators/me/profile') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  expect((await secondWrite).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\/perfil$/)
  await expect(page.getByRole('heading', { name: 'Browser Ada Actualizada Lovelace' })).toBeVisible()
  await expect(page.getByText('Cargada (privada)')).toBeVisible()
  await expect(page.locator('a[href*="e2e-only-key"]')).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Browser Ada Actualizada Lovelace' })).toBeVisible()
  expect(profileReads).toBeGreaterThanOrEqual(2)
  expect(profileWrites).toBe(2)
  const csrfResponse = await page.request.get('/api/v1/security/csrf-token')
  const csrf = (await csrfResponse.json()).csrf_token
  const invalid = await page.request.patch('/api/v1/collaborators/me/profile', {
    headers: { 'X-CSRF-Token': csrf },
    data: { nombres: 'Must not persist', especialidades: [{
      especialidad_id: '75000000-0000-4000-8000-000000000001', es_principal: false, anios_experiencia: 121,
    }] },
  })
  expect(invalid.status()).toBe(422)
  const persisted = await page.request.get('/api/v1/collaborators/me/profile')
  expect(persisted.status()).toBe(200)
  const profile = await persisted.json()
  expect(profile.nombres).toBe('Browser Ada Actualizada')
  expect(profile.numero_licencia).toBe('PRIVATE-E2E-LICENSE')
  expect(profile.especialidades).toEqual([expect.objectContaining({
    nombre: 'Tributario', es_principal: true, anios_experiencia: 7,
  })])
  expect(profile).not.toHaveProperty('cv_url')
  expect(profile).not.toHaveProperty('archivo_credencial_url')
  await page.getByRole('button', { name: 'Vista previa' }).click()
  // «Tributario · Principal» también está en /app/perfil: esperar la URL evita revisar la pantalla anterior.
  await expect(page).toHaveURL(/\/app\/perfil\/vista-previa$/)
  await expect(page.getByText('Tributario · Principal')).toBeVisible()
  await expect(page.getByText('PRIVATE-E2E-LICENSE')).toHaveCount(0)
  await expect(page.getByText('PRIVATE-E2E-ISSUER')).toHaveCount(0)
  expect(pageErrors).toEqual([])
})
