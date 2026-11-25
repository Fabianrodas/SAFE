import { expect, test } from '@playwright/test'

const user = {
  user_id: 'subscription-user-1',
  email: 'subscription@example.test',
  nombres: 'Ana',
  apellidos: 'Empresa',
  telefono: '',
  pais: 'Ecuador',
  ciudad: 'Quito',
  role: 'EMPRESA',
  mfa_enabled: false,
  permissions: [],
  profile_state: 'EMPRESA_ACTIVA',
  active_company_id: 'company-1',
  collaborator_id: null,
}

const company = {
  id: 'company-1',
  ruc: '1792146739001',
  razon_social: 'SAFE Empresa Cia Ltda',
  nombre_comercial: 'SAFE Empresa',
  tipo_persona: 'JURIDICA',
  estructura_societaria: 'Compañía limitada',
  estructura_societaria_id: 'structure-1',
  actividad_economica_id: 'activity-1',
  estado: 'ACTIVA',
  is_active: true,
  regimen_tributario: 'GENERAL',
  actividad_economica_codigo: 'F4100',
  actividad_economica_nombre: 'Construcción',
  fecha_constitucion: '2020-01-15',
  numero_empleados: 12,
  tamano_empresa: 'PEQUENA',
  etapa_negocio: 'INICIO',
  lleva_contabilidad: true,
  agente_retencion: false,
  correo_empresarial: 'contacto@example.test',
  telefono_empresarial: '+593 2 555 0101',
  sitio_web: null,
  representante: { nombre: 'Ada Lovelace', cedula: '1710034065' },
  provincia: 'Pichincha',
  ciudad: 'Quito',
  direccion: 'Av. SAFE 123',
  created_at: '2026-01-15',
}

const plans = [
  { codigo: 'ESENCIAL', nombre: 'Plan Esencial', descripcion: '', precio_mensual: '29.00', moneda: 'USD', dias_prueba: 7, nivel_soporte: 'GENERAL', destacado: false, limits: { EMPRESAS: 1, SIMULACIONES_MENSUALES: 5 }, modules: ['EMPRESAS', 'FINANZAS'] },
  { codigo: 'CRECIMIENTO', nombre: 'Plan Crecimiento', descripcion: '', precio_mensual: '59.00', moneda: 'USD', dias_prueba: 14, nivel_soporte: 'PRIORITARIO', destacado: true, limits: { EMPRESAS: 3, SIMULACIONES_MENSUALES: 20 }, modules: ['EMPRESAS', 'FINANZAS', 'SIMULADOR'] },
  { codigo: 'CORPORATIVO', nombre: 'Plan Corporativo', descripcion: '', precio_mensual: '119.00', moneda: 'USD', dias_prueba: 14, nivel_soporte: 'PRIORITARIO_DEDICADO', destacado: false, limits: { EMPRESAS: 10, SIMULACIONES_MENSUALES: 999 }, modules: ['EMPRESAS', 'FINANZAS', 'SIMULADOR'] },
  { codigo: 'ANALITICA', nombre: 'Plan Analítica', descripcion: 'Plan personalizado', precio_mensual: '39.00', moneda: 'USD', dias_prueba: 5, nivel_soporte: 'PRIORITARIO', destacado: false, limits: { EMPRESAS: 4, SIMULACIONES_MENSUALES: 22 }, modules: ['EMPRESAS', 'FINANZAS'] },
]

function subscription() {
  return {
    estado: 'PRUEBA',
    fecha_inicio: '2026-09-29',
    fecha_fin: '2026-10-05',
    proxima_renovacion: '2026-10-06',
    renovacion_automatica: true,
    fecha_cancelacion: null,
    plan: { codigo: 'ESENCIAL', nombre: 'Plan Esencial', precio_mensual: '29.00', moneda: 'USD', dias_prueba: 7 },
    proximo_plan: null,
    cambio_plan_efectivo_en: null,
    has_entitlements: true,
  }
}

async function mockPortal(page, onRequest: (method: string, path: string, body: unknown) => unknown) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const body = request.postDataJSON?.() ?? null
    const response = onRequest(request.method(), url.pathname, body)
    if (response === undefined) {
      await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
      return
    }
    if (response instanceof Response) {
      await route.fulfill({ status: response.status, json: await response.json() })
      return
    }
    await route.fulfill({ json: response })
  })
}

test('administra prueba, renovación y cancelación desde el backend', async ({ page }) => {
  let current = subscription()
  let failCancelOnce = true
  const writes: string[] = []
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await mockPortal(page, (method, path, body) => {
    if (method !== 'GET') writes.push(`${method} ${path}`)
    if (path === '/api/v1/auth/me') return { user }
    if (path === '/api/v1/companies') return [company]
    if (path === '/api/v1/public/plans') return plans
    if (path === '/api/v1/me/subscription' && method === 'GET') return current
    if (path === '/api/v1/security/csrf-token') return { csrf_token: 'csrf-subscription' }
    if (path === '/api/v1/me/subscription/renewal' && method === 'PATCH') {
      current = { ...current, renovacion_automatica: (body as { enabled: boolean }).enabled }
      return current
    }
    if (path === '/api/v1/me/subscription/cancel' && method === 'POST') {
      if (failCancelOnce) {
        failCancelOnce = false
        return new Response(JSON.stringify({ error: { code: 'TEMPORARY_FAILURE' } }), { status: 503 })
      }
      current = { ...current, estado: 'CANCELADA', renovacion_automatica: false, fecha_cancelacion: '2026-09-29T12:00:00Z' }
      expect((body as { reason: string }).reason).toBe('Cambio de planes')
      return current
    }
    return undefined
  })

  await page.goto('/app/plan/suscripcion')
  await expect(page.getByText('En periodo de prueba', { exact: true })).toBeVisible()
  await expect(page.getByText(/Renueva el 5 oct 2026|Acceso hasta 5 oct 2026/)).toBeVisible()
  await page.getByRole('switch', { name: 'Desactivar renovación automática' }).click()
  await expect(page.getByRole('switch', { name: 'Activar renovación automática' })).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('button', { name: 'Cancelar suscripción' }).click()
  await page.getByLabel('Motivo de la cancelación (opcional)').fill('Cambio de planes')
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click()
  await expect(page.getByRole('alert')).toContainText('No pudimos cancelar')
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click()
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible()
  expect(writes).toEqual([
    'PATCH /api/v1/me/subscription/renewal',
    'POST /api/v1/me/subscription/cancel',
    'POST /api/v1/me/subscription/cancel',
  ])
  expect(runtimeErrors).toEqual([])
})

test('programa el cambio al siguiente ciclo y conserva el plan vigente', async ({ page }) => {
  let current = subscription()
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await mockPortal(page, (method, path, body) => {
    if (path === '/api/v1/auth/me') return { user }
    if (path === '/api/v1/companies') return [company]
    if (path === '/api/v1/public/plans') return plans
    if (path === '/api/v1/security/csrf-token') return { csrf_token: 'csrf-subscription' }
    if (path === '/api/v1/me/subscription' && method === 'GET') return current
    if (path === '/api/v1/me/subscription/change-plan' && method === 'POST') {
      expect(body).toEqual({ plan_code: 'CORPORATIVO' })
      current = { ...current, proximo_plan: { codigo: 'CORPORATIVO', nombre: 'Plan Corporativo', precio_mensual: '119.00', moneda: 'USD' }, cambio_plan_efectivo_en: '2026-10-06' }
      return current
    }
    if (path === '/api/v1/me/subscription/change-plan' && method === 'DELETE') {
      current = { ...current, proximo_plan: null, cambio_plan_efectivo_en: null }
      return current
    }
    return undefined
  })

  await page.goto('/app/plan/cambiar')
  await page.getByRole('button', { name: 'Seleccionar Plan Corporativo' }).click()
  await expect(page.getByRole('dialog')).toContainText('No se hará ningún cobro ahora')
  await page.getByRole('button', { name: 'Confirmar cambio' }).click()
  await expect(page.getByText('Cambio a Plan Corporativo programado para el 6 oct 2026.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Plan Esencial' })).toBeVisible()
  await page.goto('/app/plan')
  await page.getByRole('button', { name: 'Deshacer cambio' }).click()
  await expect(page.getByText('Cambio a Plan Corporativo programado para el 6 oct 2026.')).toHaveCount(0)
  expect(runtimeErrors).toEqual([])
})

test('muestra y programa un plan creado desde administración con su código y precio reales', async ({ page }) => {
  let current = subscription()
  const writes: unknown[] = []
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await mockPortal(page, (method, path, body) => {
    if (path === '/api/v1/auth/me') return { user }
    if (path === '/api/v1/companies') return [company]
    if (path === '/api/v1/public/plans') return plans
    if (path === '/api/v1/me/payment-methods') return []
    if (path === '/api/v1/security/csrf-token') return { csrf_token: 'csrf-custom-plan' }
    if (path === '/api/v1/me/subscription' && method === 'GET') return current
    if (path === '/api/v1/me/subscription/change-plan' && method === 'POST') {
      writes.push(body)
      expect(body).toEqual({ plan_code: 'ANALITICA' })
      current = {
        ...current,
        proximo_plan: { codigo: 'ANALITICA', nombre: 'Plan Analítica', precio_mensual: '39.00', moneda: 'USD' },
        cambio_plan_efectivo_en: '2026-10-06',
      }
      return current
    }
    return undefined
  })

  await page.goto('/app/plan/cambiar')
  await page.getByRole('button', { name: 'Seleccionar Plan Analítica' }).click()
  await expect(page.getByRole('dialog')).toContainText('Cambiar a Plan Analítica')
  await expect(page.getByRole('dialog')).toContainText('$39 por mes')
  await page.getByRole('button', { name: 'Confirmar cambio' }).click()
  await expect(page.getByText('Cambio a Plan Analítica programado para el 6 oct 2026.')).toBeVisible()
  expect(writes).toEqual([{ plan_code: 'ANALITICA' }])
  expect(runtimeErrors).toEqual([])
})

test('carga la suscripción actual a un plan personalizado sin error de renderizado', async ({ page }) => {
  const current = {
    ...subscription(),
    plan: { codigo: 'ANALITICA', nombre: 'Plan Analítica', precio_mensual: '39.00', moneda: 'USD', dias_prueba: 5 },
  }
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await mockPortal(page, (method, path) => {
    if (path === '/api/v1/auth/me') return { user }
    if (path === '/api/v1/companies') return [company]
    if (path === '/api/v1/public/plans') return plans
    if (path === '/api/v1/me/payment-methods') return []
    if (path === '/api/v1/me/subscription' && method === 'GET') return current
    return undefined
  })

  await page.goto('/app/plan')
  await expect(page.getByRole('heading', { name: 'Plan Analítica' })).toBeVisible()
  await expect(page.getByText('4 empresas', { exact: true })).toBeVisible()
  expect(runtimeErrors).toEqual([])
})
