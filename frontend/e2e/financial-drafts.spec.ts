import { expect, test } from '@playwright/test'

const user = {
  user_id: 'financial-drafts-user-1', email: 'drafts@example.test', nombres: 'Ana',
  apellidos: 'Empresa', telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'EMPRESA',
  mfa_enabled: false, permissions: [], profile_state: 'EMPRESA_ACTIVA',
  active_company_id: 'draft-company-1', collaborator_id: null,
}

const company = {
  id: 'draft-company-1', ruc: '1792146739001', razon_social: 'SAFE Empresa Cia Ltda',
  nombre_comercial: 'SAFE Empresa', tipo_persona: 'JURIDICA', estructura_societaria: 'Compañía limitada',
  estructura_societaria_id: 'structure-1', actividad_economica_id: 'activity-1', estado: 'ACTIVA',
  is_active: true, regimen_tributario: 'GENERAL', actividad_economica_codigo: 'S9600',
  actividad_economica_nombre: 'Servicios personales', fecha_constitucion: '2020-01-15',
  numero_empleados: 12, tamano_empresa: 'PEQUENA', etapa_negocio: 'INICIO', lleva_contabilidad: true,
  agente_retencion: false, correo_empresarial: 'contacto@example.test', telefono_empresarial: '+593 2 555 0101',
  sitio_web: null, representante: { nombre: 'Ada Lovelace', cedula: '1710034065' },
  provincia: 'Pichincha', ciudad: 'Quito', direccion: 'Av. SAFE 123', created_at: '2026-01-15',
}

const concepts = [
  { id: 'concept-efectivo', codigo: 'EFECTIVO', nombre: 'Efectivo', descripcion: null,
    bloque: 'ACTIVO', tipo_dato: 'NUMERICO', unidad: 'USD', obligatorio: false,
    regla_validacion: { min: 0 }, orden_visualizacion: 10 },
  { id: 'concept-capex', codigo: 'CAPEX', nombre: 'CAPEX', descripcion: null,
    bloque: 'COMPLEMENTARIO', tipo_dato: 'NUMERICO', unidad: 'USD', obligatorio: false,
    regla_validacion: { min: 0 }, orden_visualizacion: 720 },
]

test('crea borrador, recupera error, lo lista tras refresh y permite editar URL directa', async ({ page }) => {
  let saved: Record<string, unknown> | null = null
  let failNextSave = true
  const statuses: number[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (
      new URL(response.url()).pathname === '/api/v1/companies/draft-company-1/financial-drafts'
      && response.request().method() === 'PUT'
    ) statuses.push(response.status())
  })

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-input-schema') {
      return route.fulfill({ json: { empresa_id: company.id, cluster: 'SERVICIOS', conceptos: concepts } })
    }
    if (url.pathname === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'csrf-drafts' } })
    }
    if (url.pathname === '/api/v1/companies/draft-company-1/financial-drafts' && request.method() === 'PUT') {
      const body = request.postDataJSON() as Record<string, unknown>
      if (failNextSave) {
        failNextSave = false
        return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE', message: 'Intenta de nuevo.' } } })
      }
      saved = {
        id: 'draft-period-1', empresa_id: company.id, periodo: body.periodo, version: 1,
        estado: 'BORRADOR', cluster: 'SERVICIOS', utilidad_neta: '0.00', descuadre_balance: '0.00',
        balance_cuadrado: true, observaciones: body.observaciones,
        valores: { EFECTIVO: (body.valores as Record<string, string>).EFECTIVO, CAPEX: (body.valores as Record<string, string>).CAPEX },
      }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === '/api/v1/me/financial-drafts') {
      return route.fulfill({ json: saved ? [saved] : [] })
    }
    if (url.pathname === '/api/v1/me/financial-records') {
      return route.fulfill({ json: saved ? [saved] : [] })
    }
    if (url.pathname === '/api/v1/companies/draft-company-1/financial-drafts/draft-period-1') {
      return route.fulfill(saved ? { json: saved } : { status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/financiero/nuevo')
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('08')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByRole('alert')).toContainText('Intenta de nuevo.')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page).toHaveURL(/\/app\/financiero$/)
  await expect(page.locator('tbody').getByText('Borrador', { exact: true })).toBeVisible()

  await page.reload()
  await expect(page.locator('tbody').getByText('Borrador', { exact: true })).toBeVisible()
  await page.goto('/app/financiero/draft-period-1/editar')
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await expect(page.locator('#nc-periodo')).toHaveValue('08')
  await expect(page.locator('#nc-periodo-anio')).toHaveValue('2026')
  expect(statuses).toEqual([503, 200])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('permite guardar el mes abierto y bloquea su confirmación hasta el cierre en Ecuador', async ({ page }) => {
  const localParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date())
  const year = Number(localParts.find((part) => part.type === 'year')?.value)
  const month = Number(localParts.find((part) => part.type === 'month')?.value)
  // El mes en curso en Ecuador sigue abierto; los meses futuros ya no se ofrecen en el selector.
  const openMonth = `${year}-${String(month).padStart(2, '0')}`
  let saved: Record<string, unknown> | null = null
  let submitted: Record<string, unknown> | null = null

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-input-schema') {
      return route.fulfill({ json: { empresa_id: company.id, cluster: 'SERVICIOS', conceptos: concepts } })
    }
    if (url.pathname === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'csrf-open-period' } })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts` && request.method() === 'PUT') {
      submitted = request.postDataJSON() as Record<string, unknown>
      saved = {
        id: 'draft-open-period', empresa_id: company.id, periodo: submitted.periodo, version: 1,
        revision_borrador: 1, estado: 'BORRADOR', cluster: 'SERVICIOS', utilidad_neta: '0.00',
        descuadre_balance: '0.00', balance_cuadrado: true, observaciones: submitted.observaciones,
        valores: submitted.valores, periodo_cerrado: false, sin_actividad: false,
        calidad_datos: 'PERIODO_ABIERTO',
      }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === '/api/v1/me/financial-records') return route.fulfill({ json: saved ? [saved] : [] })
    if (url.pathname === '/api/v1/me/financial-drafts') return route.fulfill({ json: saved ? [saved] : [] })
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/financiero/nuevo')
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption(openMonth.slice(0, 4))
  await page.locator('#nc-periodo').selectOption(openMonth.slice(5, 7))
  await expect(page.getByRole('status')).toContainText('sigue abierto en Ecuador')
  for (let step = 1; step < 10; step += 1) await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('button', { name: 'Finalizar carga' })).toBeDisabled()
  await expect(page.getByRole('status').last()).toContainText('todavía no está cerrado en Ecuador')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()

  await expect(page).toHaveURL(/\/app\/financiero$/)
  expect(submitted?.periodo).toBe(`${openMonth}-01`)
  expect(submitted?.sin_actividad).toBe(false)
  await expect(page.getByRole('row', { name: /Periodo abierto/ })).toBeVisible()
})

test('declara sin actividad con balance explícito y registra en cero todos los movimientos', async ({ page }) => {
  const monthParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date())
  const year = Number(monthParts.find((part) => part.type === 'year')?.value)
  const month = Number(monthParts.find((part) => part.type === 'month')?.value)
  const lastClosedDate = new Date(Date.UTC(year, month - 1, 1))
  lastClosedDate.setUTCMonth(lastClosedDate.getUTCMonth() - 1)
  const closedMonth = `${lastClosedDate.getUTCFullYear()}-${String(lastClosedDate.getUTCMonth() + 1).padStart(2, '0')}`
  const noActivityCodes: [string, string][] = [
    ['EFECTIVO', 'ACTIVO'], ['CUENTAS_COBRAR', 'ACTIVO'], ['INVENTARIOS', 'ACTIVO'],
    ['OTROS_ACTIVOS_CORRIENTES', 'ACTIVO'], ['ACTIVO_FIJO_NETO', 'ACTIVO'], ['OTROS_ACTIVOS_NO_CORRIENTES', 'ACTIVO'],
    ['CUENTAS_PAGAR', 'PASIVO'], ['DEUDA_CORTO_PLAZO', 'PASIVO'], ['OTROS_PASIVOS_CORRIENTES', 'PASIVO'],
    ['DEUDA_LARGO_PLAZO', 'PASIVO'], ['OTROS_PASIVOS_NO_CORRIENTES', 'PASIVO'],
    ['CAPITAL_SOCIAL', 'PATRIMONIO'], ['RESULTADOS_ACUMULADOS', 'PATRIMONIO'],
    ['INGRESOS_OPERACIONALES', 'INGRESO'], ['OTROS_INGRESOS', 'INGRESO'], ['COSTO_VENTAS', 'COSTO'],
    ['GASTOS_ADMINISTRACION', 'GASTO'], ['GASTOS_VENTAS', 'GASTO'], ['OTROS_GASTOS_OPERACIONALES', 'GASTO'],
    ['GASTOS_FINANCIEROS', 'GASTO'], ['IMPUESTO_RENTA', 'GASTO'],
    ['FLUJO_OPERACION', 'FLUJO_EFECTIVO'], ['FLUJO_INVERSION', 'FLUJO_EFECTIVO'],
    ['FLUJO_FINANCIAMIENTO', 'FLUJO_EFECTIVO'], ['COMPRAS_PERIODO', 'COMPLEMENTARIO'],
    ['CAPEX', 'COMPLEMENTARIO'], ['DEPRECIACION', 'COMPLEMENTARIO'],
    ['COSTO_LABORAL', 'COMPLEMENTARIO'], ['GASTO_ID', 'COMPLEMENTARIO'],
    ['UNIDADES_VENDIDAS', 'COMPLEMENTARIO'],
  ]
  const fullConceptSchema = noActivityCodes.map(([codigo, bloque], index) => ({
    id: `concept-no-activity-${index}`, codigo, nombre: codigo.replaceAll('_', ' '), descripcion: null,
    bloque, tipo_dato: 'NUMERICO', unidad: 'USD', obligatorio: false,
    regla_validacion: { min: 0 }, orden_visualizacion: index * 10,
  }))
  const recordId = 'no-activity-closed-period'
  let submitted: Record<string, unknown> | null = null
  let saved: Record<string, unknown> | null = null

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-input-schema') {
      return route.fulfill({ json: { empresa_id: company.id, cluster: 'SERVICIOS', conceptos: fullConceptSchema } })
    }
    if (url.pathname === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'csrf-no-activity' } })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts` && request.method() === 'PUT') {
      submitted = request.postDataJSON() as Record<string, unknown>
      saved = {
        id: recordId, empresa_id: company.id, periodo: submitted.periodo, version: 1,
        revision_borrador: 1, estado: 'BORRADOR', cluster: 'SERVICIOS', utilidad_neta: '0.00',
        descuadre_balance: '0.00', balance_cuadrado: true, observaciones: submitted.observaciones,
        valores: submitted.valores, periodo_cerrado: true, sin_actividad: submitted.sin_actividad,
        calidad_datos: 'SIN_ACTIVIDAD_CONFIRMADA',
      }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts/${recordId}/confirm` && request.method() === 'POST') {
      saved = { ...saved, estado: 'VIGENTE' }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-records/${recordId}`) {
      return route.fulfill(saved ? { json: saved } : { status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-records/${recordId}/indicators`) return route.fulfill({ json: [] })
    if (url.pathname === '/api/v1/me/financial-records') return route.fulfill({ json: saved ? [saved] : [] })
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/financiero/nuevo')
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption(closedMonth.slice(0, 4))
  await page.locator('#nc-periodo').selectOption(closedMonth.slice(5, 7))
  await page.getByRole('button', { name: 'Continuar' }).click()
  for (const [codigo] of noActivityCodes.filter(([, bloque]) => bloque === 'ACTIVO')) {
    await page.locator(`#nc-${codigo.toLowerCase()}`).fill('0')
  }
  await page.getByRole('button', { name: 'Continuar' }).click()
  for (const [codigo] of noActivityCodes.filter(([, bloque]) => bloque === 'PASIVO')) {
    await page.locator(`#nc-${codigo.toLowerCase()}`).fill('0')
  }
  await page.getByRole('button', { name: 'Continuar' }).click()
  for (const [codigo] of noActivityCodes.filter(([, bloque]) => bloque === 'PATRIMONIO')) {
    await page.locator(`#nc-${codigo.toLowerCase()}`).fill('0')
  }
  for (let step = 4; step < 10; step += 1) await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('checkbox', { name: /Confirmo que este mes no hubo actividad/ }).check()
  await expect(page.getByText(/Para confirmar un mes con actividad, completa todos los saldos del balance y los ingresos, costos y gastos/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Finalizar carga' })).toBeEnabled()
  await page.getByRole('button', { name: 'Finalizar carga' }).click()

  await expect(page).toHaveURL(new RegExp(`/app/financiero/${recordId}$`))
  expect(submitted?.sin_actividad).toBe(true)
  const values = submitted?.valores as Record<string, string>
  for (const [codigo] of noActivityCodes) expect(values[codigo]).toBe('0')
})

test('confirma un registro, recupera un error y conserva su estado al recargar el detalle', async ({ page }) => {
  let saved: Record<string, unknown> | null = null
  let confirmationAttempts = 0
  let saveAttempts = 0
  const recordId = 'eb39519a-7654-4bc5-8f22-e0f9bdd98d25'
  const indicatorReads: number[] = []
  const persistedRecordStatuses: number[] = []
  const financialRecordResponses: string[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.pathname.includes('financial-records')) {
      financialRecordResponses.push(`${response.status()} ${url.pathname}`)
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-records/${recordId}`) {
      persistedRecordStatuses.push(response.status())
    }
  })

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-input-schema') {
      return route.fulfill({ json: { empresa_id: company.id, cluster: 'SERVICIOS', conceptos: concepts } })
    }
    if (url.pathname === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'csrf-confirmation' } })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts`
      && request.method() === 'PUT') {
      saveAttempts += 1
      const body = request.postDataJSON() as Record<string, unknown>
      saved = {
        id: recordId, empresa_id: company.id, periodo: body.periodo, version: 1,
        estado: 'BORRADOR', cluster: 'SERVICIOS', utilidad_neta: '0.00', descuadre_balance: '0.00',
        balance_cuadrado: true, observaciones: body.observaciones,
        valores: body.valores,
      }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts/${recordId}/confirm`
      && request.method() === 'POST') {
      confirmationAttempts += 1
      if (confirmationAttempts === 1) {
        saved = { ...saved, estado: 'VIGENTE' }
        return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE', message: 'Intenta de nuevo.' } } })
      }
      saved = { ...saved, estado: 'VIGENTE' }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === '/api/v1/me/financial-records') {
      return route.fulfill({ json: saved ? [saved] : [] })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-indicator-history`) {
      return route.fulfill({ json: saved ? [{
        id: recordId,
        periodo: '2026-08-01',
        version: 1,
        estado: 'VIGENTE',
        indicadores: [
          { codigo: 'LIQ_01', valor: '2.000000', semaforo: 'VERDE' },
          { codigo: 'REN_04', valor: '0.120000', semaforo: 'VERDE' },
          { codigo: 'REN_08', valor: '0.300000', semaforo: 'VERDE' },
        ],
      }] : [] })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-records/${recordId}`) {
      return saved && (saved as Record<string, unknown>).estado === 'VIGENTE'
        ? route.fulfill({ json: saved })
        : route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-records/${recordId}/indicators`) {
      indicatorReads.push(200)
      return route.fulfill({ json: [
        { id: 'result-1', registro_financiero_id: recordId, codigo: 'LIQ_01', factor: 'LIQUIDEZ',
          nombre: 'Liquidez corriente', unidad: 'RATIO', valor: '2.000000', semaforo: 'VERDE',
          version_formula: '1.0', formula: 'ACTIVO_CORRIENTE / PASIVO_CORRIENTE', magnitudes: [] },
        { id: 'result-2', registro_financiero_id: recordId, codigo: 'SOL_01', factor: 'SOLVENCIA',
          nombre: 'Endeudamiento del activo', unidad: 'PORCENTAJE', valor: '0.500000', semaforo: 'AMARILLO',
          version_formula: '1.0', formula: 'PASIVO_TOTAL / ACTIVO_TOTAL', magnitudes: [] },
        { id: 'result-3', registro_financiero_id: recordId, codigo: 'REN_04', factor: 'RENTABILIDAD',
          nombre: 'Rentabilidad neta de ventas', unidad: 'PORCENTAJE', valor: '0.120000', semaforo: 'VERDE',
          version_formula: '1.0', formula: 'UTILIDAD_NETA / INGRESOS_OPERACIONALES', magnitudes: [] },
        { id: 'result-4', registro_financiero_id: recordId, codigo: 'REN_08', factor: 'RENTABILIDAD',
          nombre: 'ROE', unidad: 'PORCENTAJE', valor: '0.300000', semaforo: 'VERDE',
          version_formula: '1.0', formula: 'UTILIDAD_NETA / PATRIMONIO', magnitudes: [] },
      ] })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/financiero/nuevo')
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('08')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page).toHaveURL(/\/app\/financiero$/)
  await page.getByRole('button', { name: /Continuar carga del periodo/ }).click()
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  for (let step = 1; step < 10; step += 1) {
    await page.getByRole('button', { name: 'Continuar' }).click()
  }
  await expect(page.getByText(/tolerancia de USD 1.00/)).toBeVisible()
  await page.getByRole('button', { name: 'Finalizar carga' }).click()
  await expect(page.getByRole('alert')).toContainText('Intenta de nuevo.')
  await page.getByRole('button', { name: 'Finalizar carga' }).click()
  await expect(page).toHaveURL(new RegExp(`/app/financiero/${recordId}$`))
  expect(saveAttempts).toBe(2)
  await expect(page.getByText('VIGENTE', { exact: true })).toBeVisible()

  await page.reload()
  await expect.poll(() => persistedRecordStatuses, { message: JSON.stringify(financialRecordResponses) }).toEqual([200])
  await expect(page.getByText('VIGENTE', { exact: true })).toBeVisible()
  await page.goto('/app/indicadores')
  await expect(page.getByRole('heading', { name: 'Indicadores financieros' })).toBeVisible()
  await expect(page.getByText('2,00 veces', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Ver todos los indicadores' }).click()
  await expect(page.getByRole('heading', { name: 'Todos los indicadores' })).toBeVisible()
  await expect(page.getByRole('table').getByText('2,00 veces', { exact: true })).toBeVisible()
  expect(indicatorReads.length).toBeGreaterThan(0)
  expect(confirmationAttempts).toBe(2)
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('compara resultados financieros guardados y percentiles sectoriales vigentes', async ({ page }) => {
  const recordA = '822f2d4d-9e40-471a-8ae2-29185474eb33'
  const recordB = '8f864f74-8e29-4f6b-ae6e-d9593b13c6e9'
  const records = [
    { id: 'open-period-record', empresa_id: company.id, periodo: '2099-12-01', version: 1, estado: 'VIGENTE',
      revision_borrador: 1, cluster: 'SERVICIOS', utilidad_neta: '99000.00', descuadre_balance: '0.00',
      balance_cuadrado: true, observaciones: null, valores: {}, periodo_cerrado: false, sin_actividad: false,
      calidad_datos: 'PERIODO_ABIERTO' },
    { id: recordB, empresa_id: company.id, periodo: '2026-10-01', version: 1, estado: 'VIGENTE',
      revision_borrador: 1, cluster: 'SERVICIOS', utilidad_neta: '5.00', descuadre_balance: '0.00',
      balance_cuadrado: true, observaciones: null, valores: {}, periodo_cerrado: true, sin_actividad: false,
      calidad_datos: 'CIERRE_CONFIRMADO' },
    { id: recordA, empresa_id: company.id, periodo: '2026-07-01', version: 1, estado: 'VIGENTE',
      revision_borrador: 1, cluster: 'SERVICIOS', utilidad_neta: '2.00', descuadre_balance: '0.00',
      balance_cuadrado: true, observaciones: null, valores: {}, periodo_cerrado: true, sin_actividad: false,
      calidad_datos: 'CIERRE_CONFIRMADO' },
  ]
  const comparison = {
    periodo_a: { id: recordA, periodo: '2026-07-01', version: 1 },
    periodo_b: { id: recordB, periodo: '2026-10-01', version: 1 },
    indicadores: [{
      codigo: 'LIQ_01', factor: 'LIQUIDEZ', nombre: 'Liquidez corriente', unidad: 'RATIO',
      a: { valor: '2.000000', semaforo: 'VERDE' },
      b: { valor: '5.000000', semaforo: 'VERDE' },
      variacion: '3.000000', variacion_porcentual: '1.500000',
      benchmark: {
        id: 'benchmark-1', periodo_referencia: '2026-08-01', fuente: 'Muestra verificada',
        cantidad_muestra: 100, percentiles: ['1', '2', '3', '4', '5'],
        percentil_estimado: '90.000', posicion: 'DENTRO_P10_P90',
      },
    }],
  }
  const comparisonWithoutBenchmark = {
    ...comparison,
    periodo_a: comparison.periodo_b,
    periodo_b: comparison.periodo_a,
    indicadores: comparison.indicadores.map((row) => ({
      ...row,
      a: row.b,
      b: row.a,
      variacion: '-3.000000',
      variacion_porcentual: '-0.600000',
      benchmark: null,
    })),
  }
  const calls: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-records') return route.fulfill({ json: records })
    if (url.pathname === `/api/v1/companies/${company.id}/financial-record-comparison`) {
      calls.push(url.search)
      return route.fulfill({ json: url.searchParams.get('record_b_id') === recordA
        ? comparisonWithoutBenchmark
        : comparison })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/indicadores/comparar')
  await expect(page.getByRole('heading', { name: 'Comparar indicadores' })).toBeVisible()
  await expect(page.getByLabel('Periodo A').locator('option').filter({ hasText: '2099' })).toHaveCount(0)
  await expect(page.getByRole('table').getByText('Liquidez corriente', { exact: true })).toBeVisible()
  await expect(page.getByText('P90.0 · muestra 100', { exact: true })).toBeVisible()
  await expect(page.getByText('Muestra verificada · Agosto de 2026', { exact: true })).toBeVisible()
  await page.getByLabel('Periodo A').selectOption(recordB)
  await page.getByLabel('Periodo B').selectOption(recordA)
  await expect(page.getByRole('table').getByRole('columnheader', { name: 'Referencia sectorial B' })).toHaveCount(0)
  expect(calls.length).toBeGreaterThan(0)
})

type TypedFinancialDraftWrite = {
  periodo: string
  valores: Record<string, string>
  eliminar?: string[]
  revision_borrador?: number
  observaciones: string | null
  sin_actividad?: boolean
}

type TypedFinancialDraftResponse = {
  id: string
  empresa_id: string
  periodo: string
  version: number
  revision_borrador: number
  estado: 'BORRADOR'
  cluster: string
  utilidad_neta: string
  descuadre_balance: string
  balance_cuadrado: boolean
  observaciones: string | null
  valores: Record<string, string>
  periodo_cerrado?: boolean
  sin_actividad?: boolean
  calidad_datos?: 'BORRADOR' | 'PERIODO_ABIERTO' | 'SIN_ACTIVIDAD_CONFIRMADA' | 'CIERRE_CONFIRMADO'
}

test('guarda, retoma y actualiza rubros personalizados tipados sin perder valores', async ({ page }) => {
  const typedConcepts = [
    { id: 'concept-cash', codigo: 'EFECTIVO', nombre: 'Efectivo', descripcion: null,
      bloque: 'ACTIVO', tipo_dato: 'NUMERICO', unidad: 'USD', obligatorio: true,
      regla_validacion: { min: 0 }, orden_visualizacion: 10 },
    { id: 'concept-tools', codigo: 'CAPEX', nombre: 'Rubro para equipos', descripcion: null,
      bloque: 'COMPLEMENTARIO', tipo_dato: 'NUMERICO', unidad: 'USD', obligatorio: false,
      regla_validacion: { min: 0 }, orden_visualizacion: 720 },
    { id: 'concept-margin', codigo: 'MARGEN_PRUEBA', nombre: 'Margen de contribucion', descripcion: null,
      bloque: 'COMPLEMENTARIO', tipo_dato: 'PORCENTAJE', unidad: '%', obligatorio: false,
      regla_validacion: { min: 0, max: 100 }, orden_visualizacion: 721 },
    { id: 'concept-note', codigo: 'NOTA_PRUEBA', nombre: 'Detalle de la inversion', descripcion: null,
      bloque: 'COMPLEMENTARIO', tipo_dato: 'TEXTO', unidad: null, obligatorio: true,
      regla_validacion: { max_length: 120 }, orden_visualizacion: 722 },
  ]
  let saved: TypedFinancialDraftResponse | null = null
  const payloads: TypedFinancialDraftWrite[] = []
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
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-input-schema') {
      return route.fulfill({ json: { empresa_id: company.id, cluster: 'SERVICIOS', conceptos: typedConcepts } })
    }
    if (url.pathname === '/api/v1/security/csrf-token') {
      return route.fulfill({ json: { csrf_token: 'csrf-typed-drafts' } })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts`
      && request.method() === 'PUT') {
      const body = request.postDataJSON() as TypedFinancialDraftWrite
      payloads.push(body)
      const nextValues = { ...(saved?.valores ?? {}), ...body.valores }
      for (const [code, value] of Object.entries(body.valores as Record<string, string>)) {
        if (code === 'EFECTIVO') nextValues[code] = Number(value).toFixed(2)
        else if (code === 'NOTA_PRUEBA') nextValues[code] = value
        else nextValues[code] = Number(value).toFixed(4)
      }
      for (const code of body.eliminar ?? []) delete nextValues[code]
      saved = {
        id: 'draft-typed-1', empresa_id: company.id, periodo: body.periodo,
        version: 1, revision_borrador: (saved?.revision_borrador ?? 0) + 1,
        estado: 'BORRADOR', cluster: 'SERVICIOS', utilidad_neta: '0.00',
        descuadre_balance: '0.00', balance_cuadrado: true,
        observaciones: body.observaciones, valores: nextValues,
      }
      return route.fulfill({ json: saved })
    }
    if (url.pathname === '/api/v1/me/financial-drafts' || url.pathname === '/api/v1/me/financial-records') {
      return route.fulfill({ json: saved ? [saved] : [] })
    }
    if (url.pathname === `/api/v1/companies/${company.id}/financial-drafts/draft-typed-1`) {
      return saved
        ? route.fulfill({ json: saved })
        : route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/financiero/nuevo')
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('08')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('spinbutton', { name: 'Efectivo' }).fill('0')
  for (let step = 0; step < 7; step += 1) {
    await page.getByRole('button', { name: 'Continuar' }).click()
  }
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('alert')).toContainText('Detalle de la inversion es obligatorio.')
  await page.getByRole('spinbutton', { name: 'Rubro para equipos' }).fill('300')
  await page.getByRole('spinbutton', { name: 'Margen de contribucion' }).fill('12.5')
  await page.getByRole('textbox', { name: 'Detalle de la inversion' }).fill('Equipo para atender nuevos pedidos')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page).toHaveURL(/\/app\/financiero$/)

  await page.reload()
  await expect(page.getByRole('button', { name: /Continuar carga del periodo/ })).toBeVisible()
  await page.getByRole('button', { name: /Continuar carga del periodo/ }).click()
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('08')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Efectivo' })).toHaveValue('0.00')
  for (let step = 0; step < 7; step += 1) {
    await page.getByRole('button', { name: 'Continuar' }).click()
  }
  await expect(page.getByRole('spinbutton', { name: 'Rubro para equipos' })).toHaveValue('300.0000')
  await expect(page.getByRole('spinbutton', { name: 'Margen de contribucion' })).toHaveValue('12.5000')
  await expect(page.getByRole('textbox', { name: 'Detalle de la inversion' })).toHaveValue('Equipo para atender nuevos pedidos')

  await page.getByRole('spinbutton', { name: 'Margen de contribucion' }).fill('0')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page).toHaveURL(/\/app\/financiero$/)
  expect(payloads[1].revision_borrador).toBe(1)
  expect(payloads[1].valores.CAPEX).toBe('300.0000')
  expect(payloads[1].valores.MARGEN_PRUEBA).toBe('0')

  await page.getByRole('button', { name: /Continuar carga del periodo/ }).click()
  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('08')
  await page.getByRole('button', { name: 'Continuar' }).click()
  for (let step = 0; step < 7; step += 1) {
    await page.getByRole('button', { name: 'Continuar' }).click()
  }
  await page.getByRole('spinbutton', { name: 'Rubro para equipos' }).fill('')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page).toHaveURL(/\/app\/financiero$/)
  expect(payloads[2].eliminar).toContain('CAPEX')
  expect(saved?.valores.CAPEX).toBeUndefined()
  expect(saved?.valores.MARGEN_PRUEBA).toBe('0.0000')
  expect(saved?.valores.EFECTIVO).toBe('0.00')
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
