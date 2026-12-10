import { expect, test, type Page } from '@playwright/test'

const user = {
  user_id: 'company-registration-e2e',
  email: 'registro-e2e@example.test',
  nombres: 'Ana',
  apellidos: 'Pruebas',
  telefono: '',
  pais: 'Ecuador',
  ciudad: 'Quito',
  role: 'EMPRESA',
  mfa_enabled: false,
  permissions: [],
  profile_state: 'SIN_EMPRESA',
  active_company_id: null,
  collaborator_id: null,
  onboarding_state: 'PENDIENTE_EMPRESA',
  onboarding_plan_code: 'ESENCIAL',
}

const catalogs = {
  tipos_persona: [
    { codigo: 'NATURAL', nombre: 'Persona Natural' },
    { codigo: 'JURIDICA', nombre: 'Persona Jurídica' },
  ],
  regimenes_tributarios: [
    { codigo: 'GENERAL', nombre: 'Régimen General' },
    { codigo: 'RIMPE_EMPRENDEDOR', nombre: 'RIMPE Emprendedor' },
    { codigo: 'RIMPE_NEGOCIO_POPULAR', nombre: 'RIMPE Negocio Popular' },
  ],
  actividades_economicas: [
    { id: 'activity-e2e', codigo: 'M6920', nombre: 'Actividades de contabilidad', sector: null, categoria: null },
  ],
  estructuras_societarias: [
    { id: 'structure-natural', codigo: 'PN', nombre: 'Persona natural con negocio', tipo_persona: 'NATURAL' },
    { id: 'structure-sas', codigo: 'SAS', nombre: 'Sociedad por acciones simplificada', tipo_persona: 'JURIDICA' },
  ],
  tipos_contribuyente: [],
  provincias: ['Pichincha', 'Guayas'],
  opciones_booleanas: [],
}

async function prepararApi(page: Page) {
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = []
  let companyRecord: Record<string, unknown> | null = null

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    if (method !== 'GET') {
      let body: Record<string, unknown> = {}
      try { body = request.postDataJSON() as Record<string, unknown> } catch { /* solicitud sin JSON */ }
      writes.push({ method, path: url.pathname, body })
    }

    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: { user } })
    } else if (url.pathname === '/api/v1/notifications') {
      await route.fulfill({ json: { items: [] } })
    } else if (url.pathname === '/api/v1/companies' && method === 'GET') {
      await route.fulfill({ json: companyRecord ? [companyRecord] : [] })
    } else if (url.pathname === '/api/v1/tour/company-demo') {
      await route.fulfill({ json: { mode: 'TOUR', is_demo: true, read_only: true } })
    } else if (url.pathname === '/api/v1/catalogs/company-onboarding') {
      await route.fulfill({ json: catalogs })
    } else if (url.pathname === '/api/v1/catalogs/company-onboarding/validate-ruc') {
      await route.fulfill({ json: {
        is_valid: true,
        normalized_ruc: '1790012345001',
        validation_level: 'FORMATO',
        code: null,
        message: 'Formato de RUC válido.',
      } })
    } else if (url.pathname === '/api/v1/companies/company-e2e-1/dashboard') {
      await route.fulfill({ json: {
        company_id: 'company-e2e-1',
        financial: { has_data: false, latest_data_quality: null, latest_period: null, trend: [] },
        indicators: [],
        kpis: { income_change_percent: null, monthly_income: null, next_obligation: null, working_capital: null },
        obligations: { items: [], outstanding_count: 0, upcoming_count: 0 },
      } })
    } else if (url.pathname === '/api/v1/companies/company-e2e-1/diagnostic') {
      await route.fulfill({ json: {
        company_id: 'company-e2e-1',
        coverage: { available_indicators: 0, percentage: null, total_indicators: 0 },
        disclaimer: 'Datos insuficientes para emitir una lectura.',
        evidence: [],
        factors: [],
        financial_record: null,
        methodology: { approved_at: null, validated: false, version: 1 },
        professional_review_required: null,
        professional_review_status: 'NOT_CONFIGURED',
        recommendations: [],
        risks: [],
        score: null,
        score_label: null,
        semaphore_counts: { amarillo: 0, no_disponible: 0, no_interpretable: 0, rojo: 0, verde: 0 },
        status: 'NO_FINANCIAL_DATA',
        strengths: [],
      } })
    } else if (url.pathname === '/api/v1/companies' && method === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>
      companyRecord = {
        id: 'company-e2e-1',
        ruc: body.ruc,
        razon_social: body.razon_social,
        nombre_comercial: body.nombre_comercial,
        tipo_persona: body.tipo_persona,
        estructura_societaria: 'Sociedad por acciones simplificada',
        estructura_societaria_id: body.estructura_societaria_id,
        actividad_economica_id: body.actividad_economica_id,
        estado: 'ACTIVA',
        is_active: true,
        regimen_tributario: body.regimen_tributario,
        actividad_economica_codigo: 'M6920',
        actividad_economica_nombre: 'Actividades de contabilidad',
        fecha_constitucion: body.fecha_constitucion,
        numero_empleados: body.numero_empleados,
        tamano_empresa: 'PEQUENA',
        ventas_anuales: '120000.00',
        periodo_ventas_anuales: 2025,
        fuente_clasificacion_tamano: 'VENTAS_ANUALES_DECLARADAS',
        etapa_negocio: 'CRECIMIENTO',
        lleva_contabilidad: body.lleva_contabilidad,
        agente_retencion: body.agente_retencion,
        correo_empresarial: body.correo_empresarial,
        telefono_empresarial: body.telefono_empresarial,
        sitio_web: body.sitio_web,
        representante: body.representante,
        provincia: body.provincia,
        ciudad: body.ciudad,
        direccion: body.direccion,
        created_at: '2026-12-01',
      }
      await route.fulfill({ json: {
        id: 'company-e2e-1',
        ruc: body.ruc,
        razon_social: body.razon_social,
        nombre_comercial: body.nombre_comercial,
        estado: 'ACTIVA',
        regimen_tributario: body.regimen_tributario,
        tamano_empresa: 'PEQUENA',
        ventas_anuales: '120000.00',
        periodo_ventas_anuales: 2025,
        fuente_clasificacion_tamano: 'VENTAS_ANUALES_DECLARADAS',
        etapa_negocio: 'CRECIMIENTO',
        created_at: '2026-12-01',
        representante: body.representante,
        active_company_id: 'company-e2e-1',
      } })
    } else {
      await route.fulfill({ json: {} })
    }
  })

  return writes
}

async function elegir(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option }).click()
}

for (const viewport of [
  { name: 'escritorio', width: 1440, height: 900 },
  { name: 'móvil', width: 390, height: 844 },
]) {
  test(`registro empresarial completo y sin correo requerido en ${viewport.name}`, async ({ page }) => {
    const writes = await prepararApi(page)
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/app/empresa/registrar')
    await expect(page.getByRole('heading', { name: 'Datos generales' })).toBeVisible()

    await page.getByLabel('Razón social', { exact: true }).fill('Andes Contables S.A.S.')
    await page.getByLabel('Nombre comercial', { exact: true }).fill('Andes Contables')
    await page.getByRole('textbox', { name: 'RUC' }).fill('1790012345001')
    await elegir(page, 'Tipo de contribuyente', 'Persona Jurídica')
    await elegir(page, 'Estructura societaria', 'Sociedad por acciones simplificada')
    await page.getByLabel('Fecha de constitución', { exact: true }).fill('2020-05-04')
    await page.getByLabel('Número de empleados', { exact: true }).fill('0')
    await page.getByLabel('Ventas del último ejercicio (opcional)', { exact: true }).fill('120000')
    await page.getByLabel('Año de esas ventas', { exact: true }).selectOption('2025')
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('heading', { name: 'Datos fiscales' })).toBeVisible()

    await page.getByRole('combobox', { name: 'Régimen tributario' }).click()
    await expect(page.getByRole('option', { name: 'RIMPE Negocio Popular' })).toHaveCount(0)
    await page.getByRole('option', { name: 'RIMPE Emprendedor' }).click()
    await elegir(page, 'Actividad económica', 'M6920 - Actividades de contabilidad')
    await expect(page.getByRole('button', { name: 'Sí' }).first()).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('note')).toContainText('SAFE no consulta si tu RUC está vigente')
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('heading', { name: 'Contacto y representante' })).toBeVisible()

    await page.getByLabel('Correo', { exact: true }).fill('contacto@andes.ec')
    await page.getByLabel('Teléfono', { exact: true }).fill('022345678')
    await page.getByLabel('Nombre del representante legal', { exact: true }).fill('Ana Andrade')
    await page.getByLabel('Cédula del representante', { exact: true }).fill('1712345678')
    await elegir(page, 'Provincia', 'Pichincha')
    await page.getByLabel('Ciudad', { exact: true }).fill('Quito')
    await page.getByLabel('Dirección', { exact: true }).fill('Av. Amazonas 123')
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('heading', { name: 'Revisión' })).toBeVisible()
    await expect(page.getByText('Ventas declaradas del ejercicio 2025')).toBeVisible()
    await page.getByRole('button', { name: 'Registrar empresa' }).click()

    await expect(page).toHaveURL(/\/app\/dashboard$/)
    await expect(page.getByRole('heading', { name: /Hola, Ana/ })).toBeVisible()
    await expect(page.getByText(/Andes Contables/).first()).toBeVisible()
    expect(writes.map(({ method, path }) => `${method} ${path}`)).toContain('POST /api/v1/companies')
    const registration = writes.find(({ method, path }) => method === 'POST' && path === '/api/v1/companies')
    expect(registration?.body).toMatchObject({
      tipo_persona: 'JURIDICA',
      regimen_tributario: 'RIMPE_EMPRENDEDOR',
      numero_empleados: 0,
      ventas_anuales: 120000,
      periodo_ventas_anuales: 2025,
      lleva_contabilidad: true,
    })
    expect(writes.some(({ path }) => path.includes('email'))).toBe(false)
    expect(pageErrors).toEqual([])
  })
}
