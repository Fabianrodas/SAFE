import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD

async function login(page: Page) {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const response = page.waitForResponse((item) => item.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await response).status()).toBe(200)
  await page.goto('/app/perfil/editar')
  await expect(page.getByText('Cargando tus servicios…')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Agregar servicio', exact: true })).toBeEnabled()
}

test('real service CRUD survives a lost creation response without duplicates and preserves profile drafts', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await login(page)
  const requests: string[] = []
  let lostResponse = true
  let createdId: string | null = null
  await page.route('**/api/v1/collaborators/me/services**', async (route) => {
    if (route.request().method() === 'POST') {
      requests.push(route.request().headers()['idempotency-key'])
      if (lostResponse) {
        lostResponse = false
        const upstream = await route.fetch()
        expect(upstream.status()).toBe(201)
        createdId = (await upstream.json()).id
        await route.fulfill({ status: 503, json: { error: { code: 'TEST_LOST_RESPONSE', message: 'Respuesta perdida después del guardado.' } } })
        return
      }
    }
    await route.continue()
  })
  await page.getByLabel('Nombres').fill('Borrador de perfil sin guardar')
  await page.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nombre', { exact: true }).fill('Servicio E2E')
  await dialog.getByLabel('Descripción', { exact: true }).fill('Persistencia real y reintentos')
  await dialog.getByLabel('Tarifa', { exact: true }).fill('92.25')
  await dialog.getByRole('combobox', { name: 'Icono', exact: true }).click()
  await page.getByRole('option', { name: 'Análisis', exact: true }).click()
  await dialog.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Respuesta perdida')
  await expect(dialog.getByLabel('Nombre', { exact: true })).toHaveValue('Servicio E2E')
  await expect(dialog.getByLabel('Nombre', { exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Servicios', exact: true })).toBeFocused()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toBe(requests[0])
  await expect(page.getByLabel('Nombres')).toHaveValue('Borrador de perfil sin guardar')
  let list = await page.request.get('/api/v1/collaborators/me/services')
  expect((await list.json()).items.filter((item: { id: string }) => item.id === createdId)).toHaveLength(1)
  const stored = (await (await page.request.get('/api/v1/collaborators/me/services')).json()).items
  expect(stored.find((item: { id: string }) => item.id === createdId).icon_key).toBe('analytics')
  const row = page.getByRole('listitem').filter({ has: page.getByText('Servicio E2E', { exact: true }) })
  await row.getByRole('button', { name: 'Editar', exact: true }).click()
  await dialog.getByLabel('Nombre', { exact: true }).fill('Servicio E2E actualizado')
  await dialog.getByLabel('Duración estimada (minutos)').fill('120')
  await dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Servicios', exact: true })).toBeFocused()
  const updatedRow = page.getByRole('listitem').filter({ has: page.getByText('Servicio E2E actualizado', { exact: true }) })
  await updatedRow.getByRole('button', { name: 'Desactivar', exact: true }).click()
  await expect(updatedRow.getByText('Inactivo', { exact: true })).toBeVisible()
  list = await page.request.get('/api/v1/collaborators/me/services?active_only=true')
  expect((await list.json()).items.some((item: { id: string }) => item.id === createdId)).toBe(false)
  await updatedRow.getByRole('button', { name: 'Reactivar', exact: true }).click()
  await expect(updatedRow.getByText('Activo', { exact: true })).toBeVisible()
  await page.reload()
  await expect(updatedRow.getByText('Activo', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Nombres')).not.toHaveValue('Borrador de perfil sin guardar')
  const csrf = (await (await page.request.get('/api/v1/security/csrf-token')).json()).csrf_token
  const invalid = await page.request.post('/api/v1/collaborators/me/services', {
    headers: { 'X-CSRF-Token': csrf, 'Idempotency-Key': randomUUID() },
    data: { nombre: 'Inválido', modalidad: 'VIRTUAL', tarifa_referencial: '-1', duracion_estimada_minutos: true },
  })
  expect(invalid.status()).toBe(422)
  await page.goto('/app/perfil')
  await expect(page.getByRole('heading', { name: 'Servicio E2E actualizado' })).toBeVisible()
  await page.getByRole('button', { name: 'Vista previa', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Servicio E2E actualizado' })).toBeVisible()
  expect(errors).toEqual([])
})

test('mobile service dialog validates duration and completes a real creation', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  await page.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nombre', { exact: true }).fill('Servicio móvil')
  await dialog.getByLabel('Duración estimada (minutos)').fill('1.5')
  await dialog.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('minutos enteros')
  await dialog.getByLabel('Duración estimada (minutos)').fill('30')
  await dialog.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Servicio móvil', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('cancelling a lost response reloads the service actually committed by the backend', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  await login(page)
  let committedId: string | null = null
  await page.route('**/api/v1/collaborators/me/services', async (route) => {
    if (route.request().method() !== 'POST') { await route.continue(); return }
    const committed = await route.fetch()
    expect(committed.status()).toBe(201)
    committedId = (await committed.json()).id
    await route.fulfill({ status: 503, json: { error: { code: 'TEST_LOST_RESPONSE', message: 'Respuesta perdida después del guardado.' } } })
  })
  await page.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nombre', { exact: true }).fill('Servicio recuperado al cancelar')
  await dialog.getByRole('button', { name: 'Agregar servicio', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Respuesta perdida')
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Servicio recuperado al cancelar', { exact: true })).toBeVisible()
  const list = await page.request.get('/api/v1/collaborators/me/services')
  expect((await list.json()).items.filter((item: { id: string }) => item.id === committedId)).toHaveLength(1)
  await page.reload()
  await expect(page.getByText('Servicio recuperado al cancelar', { exact: true })).toBeVisible()
})
