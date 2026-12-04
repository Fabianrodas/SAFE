import { expect, test, type Page } from '@playwright/test'

const companyId = 'obligations-company-1'
const user = {
  user_id: 'obligations-user-1', email: 'obligations@example.test', nombres: 'Ana', apellidos: 'Empresa',
  telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'EMPRESA', mfa_enabled: false,
  permissions: [], profile_state: 'EMPRESA_ACTIVA', active_company_id: companyId, collaborator_id: null,
}
const company = {
  id: companyId, ruc: '1792146739001', razon_social: 'Empresa Obligaciones Cia Ltda',
  nombre_comercial: 'Empresa Obligaciones', tipo_persona: 'JURIDICA', estructura_societaria: 'Compañía limitada',
  estructura_societaria_id: 'structure-1', actividad_economica_id: 'activity-1', estado: 'ACTIVA',
  is_active: true, regimen_tributario: 'GENERAL', actividad_economica_codigo: 'S9600',
  actividad_economica_nombre: 'Servicios', fecha_constitucion: '2020-01-15', numero_empleados: 5,
  tamano_empresa: 'PEQUENA', etapa_negocio: 'INICIO', lleva_contabilidad: true, agente_retencion: false,
  correo_empresarial: 'contacto@example.test', telefono_empresarial: '+593 2 555 0101',
  sitio_web: null, representante: { nombre: 'Ada Lovelace', cedula: '1710034065' },
  provincia: 'Pichincha', ciudad: 'Quito', direccion: 'Av. SAFE 123', created_at: '2026-01-15',
}
const obligation = {
  id: '11111111-1111-4111-8111-111111111111', codigo: 'IVA_MENSUAL', nombre: 'Declaración de IVA',
  categoria: 'TRIBUTARIA', periodicidad: 'MENSUAL', periodo: '2026-08-01', fecha_limite: '2026-10-26',
  base_calculo: null, monto_estimado: null, estado: 'PENDIENTE', fecha_cumplimiento: null,
  notas: null, recordatorio_activo: false,
}

async function setup(page: Page, items: unknown[], failFirstGeneration = false) {
  const diagnostics = { obligationListCalls: 0, generationCalls: 0, completionCalls: 0, pageErrors: [] as string[], consoleErrors: [] as string[] }
  page.on('pageerror', (error) => diagnostics.pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      diagnostics.consoleErrors.push(message.text())
    }
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies' && request.method() === 'GET') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/security/csrf-token') return route.fulfill({ json: { csrf_token: 'obligations-csrf' } })
    if (url.pathname === `/api/v1/companies/${companyId}/obligations` && request.method() === 'GET') {
      diagnostics.obligationListCalls += 1
      return route.fulfill({ json: { empresa_id: companyId, periodo_desde: '2026-09-01', periodo_hasta: '2027-08-01', items } })
    }
    if (url.pathname === `/api/v1/companies/${companyId}/obligations/generate` && request.method() === 'POST') {
      diagnostics.generationCalls += 1
      if (failFirstGeneration && diagnostics.generationCalls === 1) {
        return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE', message: 'Servicio temporalmente no disponible.' } } })
      }
      return route.fulfill({ json: { created_count: 0, recalculated_count: 0, existing_count: 0, skipped: [{ codigo: 'IVA_MENSUAL', reason: 'No hay una regla revisada y vigente.' }] } })
    }
    if (url.pathname === `/api/v1/companies/${companyId}/obligations/${obligation.id}/complete` && request.method() === 'PATCH') {
      diagnostics.completionCalls += 1
      return route.fulfill({ json: {
        id: obligation.id, estado: 'CUMPLIDA', fecha_cumplimiento: '2026-09-29T12:00:00Z', notas: null,
        verificacion_externa: false, mensaje: 'Cumplimiento registrado según tu declaración; esto no confirma recepción del SRI.',
      } })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })
  return diagnostics
}

test('genera calendario sin inventar obligaciones cuando no hay reglas revisadas', async ({ page }) => {
  const diagnostics = await setup(page, [])
  await page.goto('/app/obligaciones')

  await expect(page.getByText('No existen obligaciones generadas')).toBeVisible()
  await expect.poll(() => diagnostics.obligationListCalls).toBeGreaterThan(0)
  const initialListCalls = diagnostics.obligationListCalls
  await page.getByRole('button', { name: 'Generar calendario' }).click()
  await expect(page.getByRole('status')).toContainText('No se generaron obligaciones')
  await expect(page.getByRole('status')).toContainText('No hay una regla revisada y vigente')
  expect(diagnostics.obligationListCalls).toBe(initialListCalls + 1)
  expect(diagnostics.generationCalls).toBe(1)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('recupera un error temporal al generar el calendario', async ({ page }) => {
  const diagnostics = await setup(page, [], true)
  await page.goto('/app/obligaciones')
  await page.getByRole('button', { name: 'Generar calendario' }).click()
  await expect(page.getByRole('alert')).toContainText('Servicio temporalmente no disponible')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('status')).toContainText('No se generaron obligaciones')
  expect(diagnostics.generationCalls).toBe(2)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('declara cumplimiento en backend sin atribuir verificación externa', async ({ page }) => {
  const diagnostics = await setup(page, [obligation])
  await page.goto(`/app/obligaciones/${obligation.id}`)

  await page.getByRole('button', { name: 'Marcar como cumplida' }).click()
  await expect(page.getByRole('status')).toContainText('Cumplimiento registrado según tu declaración')
  await expect(page.getByRole('status')).toContainText('SAFE no verifica la recepción ni aceptación')
  expect(diagnostics.completionCalls).toBe(1)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('persiste el intervalo del recordatorio desde el detalle de obligación', async ({ page }) => {
  const diagnostics = await setup(page, [obligation])
  let reminderPayload: unknown
  await page.route(`**/api/v1/companies/${companyId}/obligations/${obligation.id}/reminder`, async (route) => {
    reminderPayload = route.request().postDataJSON()
    return route.fulfill({ json: { id: obligation.id, activo: true, dias_anticipacion: 5 } })
  })
  await page.goto(`/app/obligaciones/${obligation.id}`)
  await page.getByRole('button', { name: 'Configurar recordatorio' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '5 días' }).first().click()
  await page.getByRole('button', { name: 'Activar recordatorio' }).click()

  await expect(page.getByRole('button', { name: 'Recordatorio activado · 5d antes' })).toBeVisible()
  expect(reminderPayload).toEqual({ activo: true, dias_anticipacion: 5 })
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('no ofrece recordatorios para una fecha antigua sin calendario comprobable', async ({ page }) => {
  const legacyObligation = {
    ...obligation,
    periodo_hasta: '2026-08-31',
    periodicidad_aplicada: 'MENSUAL',
    fecha_calculada: null,
    motivo_ajuste: null,
    version_feriados: null,
    estado_calculo: 'LEGACY_SIN_VERSION',
    recordatorio_activo: true,
  }
  const diagnostics = await setup(page, [legacyObligation])
  await page.goto(`/app/obligaciones/${obligation.id}`)

  await expect(page.getByText(/no podemos confirmar la fuente de su fecha/i)).toBeVisible()
  await expect(page.getByText(/no programamos avisos hasta validar la fecha/i)).toBeVisible()
  await expect(page.getByText('No · fecha por validar')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Configurar recordatorio' })).toHaveCount(0)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('un deep link inexistente se consulta una sola vez y muestra el estado no encontrado', async ({ page }) => {
  const diagnostics = await setup(page, [])
  await page.goto('/app/obligaciones/22222222-2222-4222-8222-222222222222')

  await expect(page.getByText('No se encontró esa obligación.')).toBeVisible()
  await expect.poll(() => diagnostics.obligationListCalls).toBe(1)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})
