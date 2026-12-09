import { expect, test } from '@playwright/test'

const payment = {
  id: 'payment-1', estado: 'PENDIENTE', monto: '29.00', moneda: 'USD', referencia: 'mock_payment1',
  fecha_intento: '2026-09-29T12:00:00Z', fecha_confirmacion: null, plan_codigo: 'ESENCIAL',
  plan_nombre: 'Plan Esencial', proveedor: 'SAFE_MOCK', factura: null, mensaje: null,
}
const subscription = {
  estado: 'VENCIDA', fecha_inicio: '2026-09-01', fecha_fin: '2026-09-07',
  proxima_renovacion: '2026-09-08', renovacion_automatica: true, fecha_cancelacion: null,
  plan: { codigo: 'ESENCIAL', nombre: 'Plan Esencial', precio_mensual: '29.00', moneda: 'USD', dias_prueba: 7 },
  proximo_plan: null, cambio_plan_efectivo_en: null, has_entitlements: false,
}
const user = {
  user_id: 'checkout-user', email: 'checkout@example.test', nombres: 'Ana', apellidos: 'Empresa',
  telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'EMPRESA', mfa_enabled: false,
  permissions: [], profile_state: 'EMPRESA_ACTIVA', active_company_id: 'company-1', collaborator_id: null,
}
const company = {
  id: 'company-1', ruc: '1792146739001', razon_social: 'SAFE Empresa Cia Ltda', nombre_comercial: 'SAFE Empresa',
  tipo_persona: 'JURIDICA', estructura_societaria: 'Compañía limitada', estructura_societaria_id: 'structure-1',
  actividad_economica_id: 'activity-1', estado: 'ACTIVA', is_active: true, regimen_tributario: 'GENERAL',
  actividad_economica_codigo: 'F4100', actividad_economica_nombre: 'Construcción', fecha_constitucion: '2020-01-15',
  numero_empleados: 12, tamano_empresa: 'PEQUENA', etapa_negocio: 'INICIO', lleva_contabilidad: true,
  agente_retencion: false, correo_empresarial: 'contacto@example.test', telefono_empresarial: '+593 2 555 0101',
  sitio_web: null, representante: { nombre: 'Ada Lovelace', cedula: '1710034065' }, provincia: 'Pichincha',
  ciudad: 'Quito', direccion: 'Av. SAFE 123', created_at: '2026-01-15',
}

test('renovación reintenta con la misma clave y el historial muestra el estado pendiente', async ({ page }) => {
  let failOnce = true
  const idempotencyKeys: string[] = []
  let payments = [] as typeof payment[]
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (path === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (path === '/api/v1/security/csrf-token') return route.fulfill({ json: { csrf_token: 'csrf-checkout' } })
    if (path === '/api/v1/public/plans') {
      return route.fulfill({ json: [
        { codigo: 'ESENCIAL', nombre: 'Plan Esencial', descripcion: null, precio_mensual: '29.00', moneda: 'USD', dias_prueba: 7, nivel_soporte: null, destacado: false, limits: {}, modules: [] },
      ] })
    }
    if (path === '/api/v1/companies/company-1/financial-usage') {
      return route.fulfill({ json: { registros: 2, vigentes: 1 } })
    }
    if (path === '/api/v1/companies/company-1/simulations') {
      return route.fulfill({
        status: 403, json: { error: { code: 'SIMULATION_MODULE_FORBIDDEN', message: 'Sin acceso al simulador.' } },
      })
    }
    if (path === '/api/v1/me/subscription') return route.fulfill({ json: subscription })
    if (path === '/api/v1/me/payment-methods') {
      return route.fulfill({ json: [{ id: 'method-1', tipo: 'Tarjeta de crédito', marca: 'Visa', ultimos_cuatro: '4242', mes_expiracion: 12, anio_expiracion: 2032, predeterminado: true, estado: 'ACTIVO' }] })
    }
    if (path === '/api/v1/me/subscription/checkout-intents' && request.method() === 'POST') {
      idempotencyKeys.push(request.headers()['idempotency-key'] ?? '')
      if (failOnce) {
        failOnce = false
        return route.fulfill({ status: 503, json: { error: { code: 'TEMPORARY_FAILURE', message: 'Intenta nuevamente.' } } })
      }
      payments = [payment]
      return route.fulfill({ status: 201, json: payment })
    }
    if (path === '/api/v1/me/payments') return route.fulfill({ json: payments })
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'No encontrado.' } } })
  })

  await page.goto('/app/plan')
  await expect(page.getByRole('heading', { name: 'Renueva tu plan' })).toBeVisible()
  await page.getByRole('button', { name: 'Solicitar renovación' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Intenta nuevamente' })).toBeVisible()
  await page.getByRole('button', { name: 'Solicitar renovación' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'registrado como pendiente' })).toBeVisible()
  expect(idempotencyKeys).toHaveLength(2)
  expect(idempotencyKeys[0]).toBeTruthy()
  expect(idempotencyKeys[1]).toBe(idempotencyKeys[0])

  await page.getByRole('button', { name: 'Ver historial de pagos' }).click()
  await expect(page.getByRole('heading', { name: 'Historial de pagos' })).toBeVisible()
  await expect(page.getByText('Pendiente', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /29 sep 2026.*Pendiente.*\$29/ })).toBeVisible()
  expect(runtimeErrors).toEqual([])
})

test('muestra los conteos financieros reales de la empresa en Plan', async ({ page }) => {
  const email = process.env.SAFE_E2E_COMPANY_EMAIL
  const password = process.env.SAFE_E2E_COMPANY_PASSWORD
  test.skip(!email || !password, 'Requiere los datos temporales del runner de navegador')

  await page.goto('/login')
  await page.locator('#login-email').fill(email!)
  await page.locator('#login-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page).toHaveURL(/\/app\/dashboard/)

  const usageRequest = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/financial-usage'),
  )
  await page.goto('/app/plan')
  const usageResponse = await usageRequest
  expect(usageResponse.status()).toBe(200)
  const usage = await usageResponse.json() as { registros: number; vigentes: number }
  expect(usage.registros).toBeGreaterThan(0)
  expect(usage.vigentes).toBeGreaterThan(0)
  await expect(page.getByText('Registros financieros guardados', { exact: true })
    .locator('..').getByText(String(usage.registros), { exact: true })).toBeVisible()
  await expect(page.getByText('Cierres financieros vigentes', { exact: true })
    .locator('..').getByText(String(usage.vigentes), { exact: true })).toBeVisible()

  await page.route('**/api/v1/auth/logout', (route) => route.fulfill({
    status: 503,
    json: { error: { code: 'TEMPORARY_FAILURE', message: 'Intenta nuevamente.' } },
  }), { times: 1 })
  await page.getByRole('button', { name: /^Menú de cuenta de/ }).click()
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('alert')).toContainText('No pudimos confirmar el cierre de sesión')
  await expect(page.getByRole('heading', { name: 'Mi plan' })).toHaveCount(0)

  const logout = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/auth/logout') && response.status() === 204,
  )
  await page.getByRole('button', { name: 'Reintentar cierre de sesión' }).click()
  await logout
  await expect(page).toHaveURL(new URL('/', page.url()).toString())
  expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401)
})
