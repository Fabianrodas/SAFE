import { expect, test } from '@playwright/test'

const user = {
  user_id: 'dashboard-user-1', email: 'dashboard@example.test', nombres: 'Ana', apellidos: 'Empresa',
  telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'EMPRESA', mfa_enabled: false,
  permissions: [], profile_state: 'EMPRESA_ACTIVA', active_company_id: 'dashboard-company-a', collaborator_id: null,
}

const company = (id: string, name: string, active: boolean) => ({
  id, ruc: active ? '1792146739001' : '1792146738001', razon_social: `${name} Cia Ltda`,
  nombre_comercial: name, tipo_persona: 'JURIDICA', estructura_societaria: 'Compañía limitada',
  estructura_societaria_id: 'structure-1', actividad_economica_id: 'activity-1', estado: 'ACTIVA',
  is_active: active, regimen_tributario: 'GENERAL', actividad_economica_codigo: 'S9600',
  actividad_economica_nombre: 'Servicios', fecha_constitucion: '2020-01-15', numero_empleados: 5,
  tamano_empresa: 'PEQUENA', etapa_negocio: 'INICIO', lleva_contabilidad: true, agente_retencion: false,
  correo_empresarial: 'contacto@example.test', telefono_empresarial: '+593 2 555 0101',
  sitio_web: null, representante: { nombre: 'Ada Lovelace', cedula: '1710034065' },
  provincia: 'Pichincha', ciudad: 'Quito', direccion: 'Av. SAFE 123', created_at: '2026-01-15',
})

const dashboardA = {
  company_id: 'dashboard-company-a',
  financial: {
    has_data: true,
    latest_period: '2026-08-01',
    trend: [
      { period: '2026-07-01', income: '100000.00', expenses: '70000.00', net_income: '30000.00' },
      { period: '2026-08-01', income: '120000.00', expenses: '85000.00', net_income: '35000.00' },
    ],
  },
  kpis: {
    monthly_income: '120000.00', income_change_percent: '20.00', working_capital: '25000.00',
    next_obligation: {
      id: 'obligation-a', name: 'IVA mensual', period: '2026-08-01', due_date: '2026-10-04',
      estimated_amount: '1200.00', status: 'PROXIMA',
    },
  },
  indicators: [{
    code: 'REN_04', name: 'Margen neto', value: '0.150000', unit: 'PORCENTAJE',
    semaphore: 'VERDE', trend: 'up',
  }],
  obligations: {
    outstanding_count: 1,
    upcoming_count: 1,
    items: [{
      id: 'obligation-a', name: 'IVA mensual', period: '2026-08-01', due_date: '2026-10-04',
      estimated_amount: '1200.00', status: 'PROXIMA',
    }],
  },
}

const emptyDashboard = {
  company_id: 'dashboard-company-b',
  financial: { has_data: false, latest_period: null, trend: [] },
  kpis: { monthly_income: null, income_change_percent: null, working_capital: null, next_obligation: null },
  indicators: [],
  obligations: { outstanding_count: 0, upcoming_count: 0, items: [] },
}

test('carga el agregado persistido, recupera errores y refresca al cambiar de empresa', async ({ page }) => {
  let companyACalls = 0
  let failDiagnostic = true
  const dashboardCalls: string[] = []
  const diagnosticCalls: string[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies' && request.method() === 'GET') {
      return route.fulfill({ json: [company('dashboard-company-a', 'Empresa Alfa', true), company('dashboard-company-b', 'Empresa Beta', false)] })
    }
    if (url.pathname === '/api/v1/security/csrf-token') return route.fulfill({ json: { csrf_token: 'dashboard-csrf' } })
    if (url.pathname === '/api/v1/companies/dashboard-company-b/activate' && request.method() === 'POST') {
      return route.fulfill({ json: { active_company_id: 'dashboard-company-b' } })
    }
    if (url.pathname.endsWith('/diagnostic')) {
      const companyId = url.pathname.split('/')[4]!
      diagnosticCalls.push(companyId)
      if (companyId === 'dashboard-company-a') {
        // Falla hasta que el usuario pulsa reintentar: no depender de cuántas veces
        // monte el efecto (StrictMode en dev hace dos llamadas, el build una).
        if (failDiagnostic) {
          return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
        }
        return route.fulfill({ json: {
          company_id: companyId,
          status: 'REGLAS_NO_VALIDADA',
          financial_record: { id: 'record-a', periodo: '2026-08-01', version: 1 },
          score: null,
          coverage: { available_indicators: 18, total_indicators: 23, percentage: '78.26' },
          strengths: ['REN_04'], risks: [], recommendations: [],
          professional_review_required: null, professional_review_status: 'NOT_CONFIGURED',
          evidence: [{ id: 'indicator-a', codigo: 'REN_04', factor: 'RENTABILIDAD', nombre: 'Margen neto',
            unidad: 'PORCENTAJE', valor: '0.150000', semaforo: 'VERDE', formula_version: '1.0', formula: 'UTILIDAD_NETA / INGRESOS_OPERACIONALES' }],
          disclaimer: 'Resumen informativo basado en datos disponibles; no sustituye asesoría profesional.',
        } })
      }
      return route.fulfill({ json: {
        company_id: companyId,
        status: 'NO_FINANCIAL_DATA',
        financial_record: null,
        score: null,
        coverage: { available_indicators: 0, total_indicators: 0, percentage: null },
        strengths: [], risks: [], recommendations: [],
        professional_review_required: null, professional_review_status: 'NOT_CONFIGURED',
        evidence: [],
        disclaimer: 'Resumen informativo basado en datos disponibles; no sustituye asesoría profesional.',
      } })
    }
    if (url.pathname.endsWith('/dashboard')) {
      const companyId = url.pathname.split('/')[4]!
      dashboardCalls.push(companyId)
      if (companyId === 'dashboard-company-a') {
        companyACalls += 1
        if (companyACalls === 1) {
          return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
        }
        return route.fulfill({ json: dashboardA })
      }
      return route.fulfill({ json: emptyDashboard })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/dashboard')
  await expect(page.getByRole('alert', { name: 'diagnostic-load-error' })).toBeVisible()
  failDiagnostic = false
  await page.getByRole('button', { name: 'Reintentar diagnóstico' }).click()
  await expect(page.getByText('1 de 1 indicadores saludables')).toBeVisible()
  await expect(page.getByText('No se generó un puntaje de salud')).toBeVisible()
  await expect(page.getByText('no sustituye asesoría profesional')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos cargar el dashboard' })).toBeVisible()
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByText('$120.000', { exact: true })).toBeVisible()
  await expect(page.getByText('Capital de trabajo')).toBeVisible()
  await expect(page.getByText('IVA mensual', { exact: true }).first()).toBeVisible()
  await page.getByText('Ver los 1 indicadores evaluados').click()
  const evidencia = page.getByRole('list', { name: 'Evidencia financiera' })
  await expect(evidencia.getByText('Margen neto', { exact: true })).toBeVisible()
  await expect(evidencia.getByText(/^15,0\s%$/)).toBeVisible()

  await page.getByRole('button', { name: /Empresa Alfa RUC/ }).click()
  await page.getByRole('menuitem', { name: /Empresa Beta/ }).click()
  await expect(page.getByRole('heading', { name: 'Hola, Ana' })).toBeVisible()
  await expect(page.getByText('Empresa Beta', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Sin datos', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Todavía no hay periodos financieros confirmados para mostrar.')).toBeVisible()
  await expect(page.getByText('No hay indicadores guardados para mostrar.')).toBeVisible()
  await expect(page.getByText('No hay obligaciones vigentes registradas.')).toBeVisible()
  await expect(page.getByText('Confirma un registro financiero para ver la cobertura diagnóstica.')).toBeVisible()
  expect(companyACalls).toBe(2)
  expect(diagnosticCalls).toContain('dashboard-company-b')
  expect(dashboardCalls).toContain('dashboard-company-b')
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('no muestra datos de Tour cuando falla el dashboard de una empresa real', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies' && request.method() === 'GET') {
      return route.fulfill({ json: [company('dashboard-real-company', 'Empresa Real', true)] })
    }
    if (url.pathname.endsWith('/dashboard') || url.pathname.endsWith('/diagnostic')) {
      return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/dashboard')
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos cargar el dashboard' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible()
  await expect(page.getByRole('alert', { name: 'diagnostic-load-error' })).toBeVisible()
  await expect(page.getByText('$48.230', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Ingresos del mes', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Declaración de IVA', { exact: true })).toHaveCount(0)
})

test('muestra datos de Tour cuando el servidor confirma explícitamente el modo', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies' && request.method() === 'GET') {
      return route.fulfill({ json: [] })
    }
    if (url.pathname === '/api/v1/tour/company-demo') {
      return route.fulfill({ json: {
        mode: 'TOUR', is_demo: true, read_only: true, dataset: 'tour-v1', notice: 'Modo de referencia.',
      } })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/dashboard')
  await expect(page.getByText('$48.230', { exact: true })).toBeVisible()
  await expect(page.getByText('Ingresos del mes', { exact: true })).toBeVisible()
  await expect(page.getByText('Declaración de IVA', { exact: true }).first()).toBeVisible()
})
