import { expect, test } from '@playwright/test'

const user = {
  user_id: 'financial-history-user-1', email: 'history@example.test', nombres: 'Ana',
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

const versions = [
  'eb39519a-7654-4bc5-8f22-e0f9bdd98d21',
  'eb39519a-7654-4bc5-8f22-e0f9bdd98d22',
  'eb39519a-7654-4bc5-8f22-e0f9bdd98d23',
]
const septemberId = 'eb39519a-7654-4bc5-8f22-e0f9bdd98d24'

function financialRecord(id: string, period: string, version: number, state: 'VIGENTE' | 'REEMPLAZADO') {
  return {
    id,
    empresa_id: company.id,
    periodo: period,
    version,
    revision_borrador: 1,
    estado: state,
    cluster: 'SERVICIOS',
    utilidad_neta: '100.00',
    descuadre_balance: '0.00',
    balance_cuadrado: true,
    observaciones: null,
    valores: {
      EFECTIVO: '1000.00',
      CAPITAL_SOCIAL: '1000.00',
      INGRESOS_OPERACIONALES: '100.00',
    },
    periodo_cerrado: true,
    sin_actividad: false,
    cierre_completo: true,
    calidad_datos: 'CIERRE_CONFIRMADO',
  }
}

const records = [
  financialRecord(versions[0]!, '2026-10-01', 1, 'REEMPLAZADO'),
  financialRecord(versions[1]!, '2026-10-01', 2, 'REEMPLAZADO'),
  financialRecord(versions[2]!, '2026-10-01', 3, 'VIGENTE'),
  financialRecord(septemberId, '2026-09-01', 1, 'VIGENTE'),
]

const history = [
  { id: versions[0], version: 1, estado: 'REEMPLAZADO', creado_en: '2026-11-01T12:00:00Z',
    reemplazado_en: '2026-12-01T12:00:00Z', sustituido_por_version: 2 },
  { id: versions[1], version: 2, estado: 'REEMPLAZADO', creado_en: '2026-12-01T12:01:00Z',
    reemplazado_en: '2026-12-02T12:00:00Z', sustituido_por_version: 3 },
  { id: versions[2], version: 3, estado: 'VIGENTE', creado_en: '2026-12-02T12:01:00Z',
    reemplazado_en: null, sustituido_por_version: null },
]

const uninterpretableLiquidity = {
  id: '00000000-0000-0000-0000-000000000044',
  registro_financiero_id: versions[0],
  codigo: 'LIQ_01',
  factor: 'LIQUIDEZ',
  nombre: 'Liquidez corriente',
  unidad: 'RATIO',
  valor: null,
  semaforo: 'NO_DISPONIBLE',
  estado_calculo: 'NO_INTERPRETABLE',
  version_formula: '1.0',
  formula: 'ACTIVO_CORRIENTE / PASIVO_CORRIENTE',
  magnitudes: [],
  umbral_bueno: '1.5',
  umbral_regular: '1.0',
  mejor_si_mayor: true,
}

test('muestra el historial de un enlace antiguo tras recargar y compara meses actuales distintos', async ({ page }) => {
  const historyReads: string[] = []
  const indicatorReads: string[] = []
  const comparisonReads: string[] = []
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/companies') return route.fulfill({ json: [company] })
    if (url.pathname === '/api/v1/me/financial-records') return route.fulfill({ json: records })
    const indicatorsMatch = url.pathname.match(/\/api\/v1\/companies\/([^/]+)\/financial-records\/([0-9a-f-]{36})\/indicators$/i)
    if (indicatorsMatch) {
      indicatorReads.push(indicatorsMatch[2]!)
      return route.fulfill({ json: [uninterpretableLiquidity] })
    }
    if (url.pathname === '/api/v1/companies/draft-company-1/financial-record-comparison') {
      comparisonReads.push(url.search)
      return route.fulfill({ json: {
        periodo_a: { id: septemberId, periodo: '2026-09-01', version: 1 },
        periodo_b: { id: versions[2], periodo: '2026-10-01', version: 3 },
        indicadores: [{
          codigo: 'LIQ_01', factor: 'LIQUIDEZ', nombre: 'Liquidez corriente', unidad: 'RATIO',
          mejor_si_mayor: true,
          a: { valor: '2.000000', semaforo: 'VERDE', estado_calculo: 'CALCULADO' },
          b: { valor: null, semaforo: 'NO_DISPONIBLE', estado_calculo: 'NO_INTERPRETABLE' },
          variacion: null, variacion_porcentual: null, benchmark: null,
        }],
      } })
    }
    const match = url.pathname.match(/\/financial-records\/([0-9a-f-]{36})(?:\/(history))?$/i)
    if (match?.[2] === 'history') {
      historyReads.push(match[1]!)
      return route.fulfill({ json: history })
    }
    if (match) {
      const record = records.find((item) => item.id === match[1])
      return record
        ? route.fulfill({ json: record })
        : route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto(`/app/financiero/${versions[0]}`)
  await expect(page.getByRole('heading', { name: 'Octubre de 2026' })).toBeVisible()
  await page.getByRole('tab', { name: /Indicadores/ }).click()
  await expect(page.getByText('No interpretable').first()).toBeVisible()
  await expect.poll(() => indicatorReads).toContain(versions[0])
  await page.getByRole('tab', { name: /Diagnóstico y versiones/ }).click()
  const historyCard = page.getByRole('heading', { name: 'Historial de versiones' }).locator('..')
  await expect(historyCard.getByText('v2', { exact: true })).toBeVisible()
  await expect(historyCard.getByText('v3', { exact: true })).toBeVisible()
  await expect(historyCard.getByText(/Sustituida por v3/)).toBeVisible()

  await historyCard.getByText('v3', { exact: true })
    .locator('xpath=ancestor::li')
    .getByRole('button', { name: 'Ver' })
    .click()
  await expect(page).toHaveURL(new RegExp(`/app/financiero/${versions[2]}$`))
  await page.reload()
  await page.getByRole('tab', { name: /Diagnóstico y versiones/ }).click()
  const refreshedHistory = page.getByRole('heading', { name: 'Historial de versiones' }).locator('..')
  await expect(refreshedHistory.getByText('v1', { exact: true })).toBeVisible()
  await expect(refreshedHistory.getByText('v2', { exact: true })).toBeVisible()
  await expect(refreshedHistory.getByText(/Sustituida por v2/)).toBeVisible()
  await expect(refreshedHistory.getByText(/Sustituida por v3/)).toBeVisible()

  await page.goto('/app/financiero/comparar')
  await expect(page.getByRole('heading', { name: 'Comparar periodos' })).toBeVisible()
  const selectors = page.getByRole('combobox')
  await expect(selectors.nth(0)).toHaveValue(septemberId)
  await expect(selectors.nth(1)).toHaveValue(versions[2]!)
  await expect(selectors.nth(0).getByRole('option')).toHaveCount(2)
  await expect(selectors.nth(0).locator('option', { hasText: /Octubre de 2026 \(v[12]\)/ })).toHaveCount(0)
  await expect(page.getByText('No interpretable').first()).toBeVisible()
  expect(comparisonReads.length).toBeGreaterThan(0)
  expect(historyReads).toContain(versions[0])
  expect(historyReads).toContain(versions[2])
  expect(pageErrors).toEqual([])
})
