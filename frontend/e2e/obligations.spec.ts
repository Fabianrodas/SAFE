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
function fechaEnDias(dias: number): string {
  const fecha = new Date()
  fecha.setDate(fecha.getDate() + dias)
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
}

const obligation = {
  id: '11111111-1111-4111-8111-111111111111', codigo: 'IVA_MENSUAL', nombre: 'Declaración de IVA',
  categoria: 'TRIBUTARIA', periodicidad: 'MENSUAL', periodo: '2026-08-01', fecha_limite: fechaEnDias(5),
  periodo_hasta: '2026-08-31', fecha_calculada: null, motivo_ajuste: null, version_feriados: 'SRI-2026.1',
  estado_calculo: 'CALCULADA', estado_monto: 'SIN_DATOS_PARA_ESTIMAR', traza_monto: null,
  base_calculo: null, monto_estimado: null, estado: 'PENDIENTE', fecha_cumplimiento: null,
  notas: null, recordatorio_activo: false,
}

async function setup(page: Page, items: unknown[], failFirstGeneration = false) {
  const diagnostics = { obligationListCalls: 0, obligationDueRanges: [] as string[], generationCalls: 0, completionCalls: 0, detailCalls: 0, pageErrors: [] as string[], consoleErrors: [] as string[] }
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
      diagnostics.obligationDueRanges.push(`${url.searchParams.get('fecha_limite_desde')}:${url.searchParams.get('fecha_limite_hasta')}`)
      return route.fulfill({ json: { empresa_id: companyId, fecha_limite_desde: '2026-09-01', fecha_limite_hasta: '2027-08-31', items } })
    }
    const detailMatch = url.pathname.match(new RegExp(`^/api/v1/companies/${companyId}/obligations/([^/]+)$`))
    if (detailMatch && request.method() === 'GET') {
      diagnostics.detailCalls += 1
      const detail = items.find((item) => (item as { id?: string }).id === detailMatch[1])
      return detail
        ? route.fulfill({ json: detail })
        : route.fulfill({ status: 404, json: { error: { code: 'OBLIGATION_INSTANCE_NOT_FOUND' } } })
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

test('consulta vencimientos al navegar a un mes fuera del rango inicial', async ({ page }) => {
  const diagnostics = await setup(page, [])
  const now = new Date()
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastDay = new Date(previous.getFullYear(), previous.getMonth() + 1, 0)
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  await page.goto('/app/obligaciones')
  await expect.poll(() => diagnostics.obligationListCalls).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Mes anterior' }).click()

  await expect.poll(() => diagnostics.obligationDueRanges.at(-1)).toBe(`${iso(previous)}:${iso(lastDay)}`)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('no muestra cumplimiento total cuando no hay obligaciones y agrupa vencimientos por fecha', async ({ page }) => {
  const today = new Date()
  const nextDueDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 5)
  const dueDate = `${nextDueDate.getFullYear()}-${String(nextDueDate.getMonth() + 1).padStart(2, '0')}-${String(nextDueDate.getDate()).padStart(2, '0')}`
  const currentPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`
  const previousPeriodDate = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  const previousPeriod = `${previousPeriodDate.getFullYear()}-${String(previousPeriodDate.getMonth() + 1).padStart(2, '0')}-01`
  const emptyDiagnostics = await setup(page, [])
  await page.goto('/app/obligaciones')
  await expect(page.getByText('Sin obligaciones para el periodo')).toBeVisible()
  await expect(page.getByText('100%')).toHaveCount(0)
  expect(emptyDiagnostics.pageErrors).toEqual([])

  const groupedDiagnostics = await setup(page, [
    { ...obligation, id: 'due-cycle-november', periodo: previousPeriod, fecha_limite: dueDate },
    { ...obligation, id: 'due-cycle-december', periodo: currentPeriod, fecha_limite: dueDate },
  ])
  await page.goto('/app/obligaciones')
  const sharedDueDate = page.getByRole('button', { name: /Declaración de IVA, Próxima; Declaración de IVA, Próxima/ })
  await expect(sharedDueDate).toBeVisible()
  await sharedDueDate.click()
  const duePanel = page.getByText(/^Vencen el /).locator('..')
  const detailButtons = duePanel.getByRole('button', { name: 'Ver detalle' })
  await expect(detailButtons).toHaveCount(2)
  for (const [index, id] of ['due-cycle-november', 'due-cycle-december'].entries()) {
    await detailButtons.nth(index).click()
    await expect(page).toHaveURL(new RegExp(`/app/obligaciones/${id}$`))
    await expect(page.getByRole('heading', {
      name: index === 0
        ? /Declaración de IVA — noviembre de 2026/i
        : /Declaración de IVA — diciembre de 2026/i,
    })).toBeVisible()
    if (index === 0) {
      await page.goto('/app/obligaciones')
      await page.getByRole('button', { name: /Declaración de IVA, Próxima; Declaración de IVA, Próxima/ }).click()
    }
  }
  expect(groupedDiagnostics.pageErrors).toEqual([])
  expect(groupedDiagnostics.consoleErrors).toEqual([])
})

test('abre por identidad una obligación retirada y conserva su explicación histórica', async ({ page }) => {
  const retired = {
    ...obligation,
    id: 'retired-profile-obligation',
    periodo_hasta: '2026-12-31',
    periodicidad: 'MENSUAL',
    estado: 'NO_APLICA',
    retirada_perfil_en: '2026-12-04',
    motivo_retiro: 'PROFILE_MISMATCH',
  }
  const diagnostics = await setup(page, [retired])

  await page.goto(`/app/obligaciones/${retired.id}`)

  await expect(page.getByRole('note')).toContainText(/se retiró del calendario/i)
  await expect(page.getByRole('button', { name: 'Marcar como cumplida' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Configurar recordatorio' })).toHaveCount(0)
  await expect.poll(() => diagnostics.detailCalls).toBe(1)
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

test('suma montos confirmados, señala faltantes y deja revisar el origen del cálculo', async ({ page }) => {
  const dueDate = fechaEnDias(10)
  const items = [
    {
      ...obligation, id: 'estimated-1', monto_estimado: '125.50', estado_monto: 'ESTIMADO',
      traza_monto: {
        periodo_desde: '2026-01-01', periodo_hasta: '2026-01-31',
        regla: { nombre: 'IVA aprobado', revision: 'revision-1', vigente_desde: '2026-01-01', vigente_hasta: null },
        fuente_normativa: { nombre: 'Normativa de prueba', url: 'https://www.sri.gob.ec/normativa' },
        datos_financieros: [{ nombre: 'Ventas del mes', valor: '1000', unidad: 'USD', periodo_desde: '2026-01-01', periodo_hasta: '2026-01-01', versiones: [1] }],
        parametros: [{ nombre: 'Tasa de prueba', valor: '0.1255', unidad: 'proporción', fuente: 'https://www.sri.gob.ec/tasa' }],
        resultado_sin_redondear: '125.50', redondeo: 'USD a centavos con redondeo comercial',
      },
      fecha_limite: dueDate,
    },
    { ...obligation, id: 'estimated-zero', monto_estimado: '0.00', estado_monto: 'CERO_COMPROBADO', traza_monto: null, fecha_limite: dueDate },
    { ...obligation, id: 'no-data', monto_estimado: null, estado_monto: 'SIN_DATOS_PARA_ESTIMAR', traza_monto: null, fecha_limite: dueDate },
    { ...obligation, id: 'needs-review', monto_estimado: '400.00', estado_monto: 'PENDIENTE_REVISION', traza_monto: null, fecha_limite: dueDate },
    { ...obligation, id: 'not-applicable', monto_estimado: '30.00', estado_monto: 'NO_APLICA', estado: 'NO_APLICA', traza_monto: null, fecha_limite: dueDate },
  ]
  const diagnostics = await setup(page, items)
  await page.goto('/app/obligaciones')
  await page.getByRole('button', { name: 'Vista de lista' }).click()

  const summary = page.getByRole('status', { name: 'Resumen de montos visibles' })
  await expect(summary).toContainText('Subtotal conocido de 4 obligaciones: $125,50')
  await expect(summary).toContainText('2 sin monto confirmado')
  await expect(page.getByText('Sin datos para estimar')).toBeVisible()
  await expect(page.getByText('Pendiente de revisión')).toBeVisible()
  await expect(page.getByText('No aplica').first()).toBeVisible()

  await page.getByRole('button', { name: 'Ver detalle' }).first().click()
  await expect(page.getByRole('region', { name: 'Origen del monto estimado' })).toContainText(/enero de 2026/i)
  await expect(page.getByRole('link', { name: 'Normativa de prueba' })).toHaveAttribute('href', 'https://www.sri.gob.ec/normativa')
  await expect(page.getByText('Ventas del mes')).toBeVisible()
  await expect(page.getByText('Tasa de prueba')).toBeVisible()
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})

test('persiste el intervalo del recordatorio desde el detalle de obligación', async ({ page }) => {
  const diagnostics = await setup(page, [obligation])
  const reminderPayloads: { activo: boolean; dias_anticipacion: number }[] = []
  await page.route(`**/api/v1/companies/${companyId}/obligations/${obligation.id}/reminder`, async (route) => {
    const payload = route.request().postDataJSON() as { activo: boolean; dias_anticipacion: number }
    reminderPayloads.push(payload)
    return route.fulfill({ json: { id: obligation.id, ...payload } })
  })
  await page.goto(`/app/obligaciones/${obligation.id}`)
  await page.getByRole('button', { name: 'Configurar recordatorio' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '5 días' }).first().click()
  await page.getByRole('button', { name: 'Activar recordatorio' }).click()

  await expect(page.getByRole('status')).toContainText('Recordatorio activado · 5d antes')
  await page.getByRole('button', { name: 'Cambiar anticipación' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel(/número de días personalizado/i)).toHaveAttribute('max', '5')
  await expect(dialog.getByRole('button', { name: '7 días' })).toHaveCount(0)
  await dialog.getByLabel(/número de días personalizado/i).fill('3')
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByRole('status')).toContainText('Recordatorio activado · 3d antes')
  await page.getByRole('button', { name: 'Desactivar recordatorio' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Desactivar' }).click()
  await expect(page.getByRole('button', { name: 'Configurar recordatorio' })).toBeVisible()
  expect(reminderPayloads).toEqual([
    { activo: true, dias_anticipacion: 5 },
    { activo: true, dias_anticipacion: 3 },
    { activo: false, dias_anticipacion: 3 },
  ])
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

test('un deep link inexistente consulta su identidad una sola vez y muestra que no existe', async ({ page }) => {
  const diagnostics = await setup(page, [])
  await page.goto('/app/obligaciones/22222222-2222-4222-8222-222222222222')

  await expect(page.getByText('No se encontró esa obligación.')).toBeVisible()
  await expect.poll(() => diagnostics.detailCalls).toBe(1)
  expect(diagnostics.pageErrors).toEqual([])
  expect(diagnostics.consoleErrors).toEqual([])
})
