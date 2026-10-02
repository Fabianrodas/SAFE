import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD

test('weekly availability persists, rejects overlap in the editor, and survives refresh', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  const pageErrors: string[] = []
  const writes: number[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  page.on('response', (response) => {
    if (
      response.url().includes('/api/v1/collaborators/me/profile') &&
      response.request().method() === 'PATCH'
    ) writes.push(response.status())
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const loginResponse = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await loginResponse).status()).toBe(200)

  await page.goto('/app/perfil/editar?seccion=disponibilidad')
  await expect(page.getByRole('heading', { name: 'Disponibilidad' })).toBeVisible()
  await page.getByRole('switch', { name: 'Disponible los Lunes' }).click()
  await page.getByRole('button', { name: 'Agregar bloque' }).first().click()
  const start = page.getByLabel('Hora de inicio, Lunes')
  await expect(start).toHaveValue('09:00')
  await page.getByRole('button', { name: 'Agregar bloque' }).first().click()
  await expect(page.getByLabel('Hora de inicio, Lunes').nth(1)).toHaveValue('10:00')
  await expect(page.getByLabel('Hora de fin, Lunes').nth(1)).toHaveValue('11:00')

  await page.getByLabel('Hora de inicio, Lunes').nth(1).fill('09:30')
  await expect(page.getByRole('alert')).toContainText('se solapa')
  await expect(page.getByLabel('Hora de inicio, Lunes').nth(1)).toHaveValue('10:00')

  const saved = page.waitForResponse(
    (response) => response.url().includes('/api/v1/collaborators/me/profile') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  expect((await saved).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\/perfil$/)
  await expect(page.getByRole('heading', { name: 'Horario de atención' })).toBeVisible()
  await expect(page.getByText(/09:00–10:00/)).toBeVisible()
  await expect(page.getByText(/10:00–11:00/)).toBeVisible()

  await page.reload()
  await expect(page.getByText(/09:00–10:00/)).toBeVisible()
  await expect(page.getByText(/10:00–11:00/)).toBeVisible()
  const profile = await page.request.get('/api/v1/collaborators/me/profile')
  expect(profile.status()).toBe(200)
  const body = await profile.json()
  expect(body.disponibilidad_version).toBeGreaterThan(0)
  expect(body.horarios_disponibilidad).toEqual([
    expect.objectContaining({ dia_semana: 1, hora_inicio: '09:00:00', hora_fin: '10:00:00' }),
    expect.objectContaining({ dia_semana: 1, hora_inicio: '10:00:00', hora_fin: '11:00:00' }),
  ])
  expect(writes).toEqual([200])
  expect(pageErrors).toEqual([])
})
