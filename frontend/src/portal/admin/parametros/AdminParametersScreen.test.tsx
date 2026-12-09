import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import {
  createAdminFinancialRecord,
  createAdminMasterCatalogRecord,
  createAdminSimulationRecord,
  getCompanyOnboardingCatalogs,
  getAdminFinancialCatalog,
  getAdminSimulationCatalog,
  updateAdminFinancialRecord,
  getAdminMasterCatalog,
  updateAdminMasterCatalogRecord,
  createAdminNormativeRecord,
  getAdminNormativeCatalog,
  publishAdminNormativeRule,
  reviewAdminNormativeRule,
  stepUpAdminAuthorization,
  submitAdminNormativeRuleReview,
  updateAdminSimulationRecord,
  type AdminFinancialCatalog,
} from '@/api/public'
import { AdminParametersScreen } from './AdminParametersScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

vi.mock('@/api/public', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/public')>()
  return {
    ...original,
    createAdminFinancialRecord: vi.fn(),
    createAdminMasterCatalogRecord: vi.fn(),
    getAdminMasterCatalog: vi.fn(),
    updateAdminMasterCatalogRecord: vi.fn(),
    createAdminSimulationRecord: vi.fn(),
    getCompanyOnboardingCatalogs: vi.fn(),
    getAdminFinancialCatalog: vi.fn(),
    getAdminSimulationCatalog: vi.fn(),
    updateAdminFinancialRecord: vi.fn(),
    updateAdminSimulationRecord: vi.fn(),
    createAdminNormativeRecord: vi.fn(),
    getAdminNormativeCatalog: vi.fn(),
    publishAdminNormativeRule: vi.fn(),
    reviewAdminNormativeRule: vi.fn(),
    stepUpAdminAuthorization: vi.fn(),
    submitAdminNormativeRuleReview: vi.fn(),
    updateAdminNormativeRecord: vi.fn(),
    getAdminAuthorization: authorizationApi.getAdminAuthorization,
  }
})

const authorizationApi = vi.hoisted(() => ({ getAdminAuthorization: vi.fn() }))

const emptyCatalog = {
  norms: [],
  obligations: [],
  rules: [],
  parameters: [],
  audits: [],
  formulas_require_expert_review: true,
  current_date: '2026-10-02',
}

const emptyFinancialCatalog = {
  concepts: [],
  cluster_concepts: [],
  magnitudes: [],
  indicators: [],
  cluster_indicators: [],
  benchmarks: [],
  clusters: [],
  audits: [],
  current_date: '2026-10-02',
}

const emptySimulationCatalog = { scenarios: [], audits: [] }

afterEach(() => vi.resetAllMocks())

beforeEach(() => {
  authorizationApi.getAdminAuthorization.mockResolvedValue({
    permissions: ['ADMIN_ACCESS'], step_up_valid_until: null,
  })
  vi.mocked(getAdminNormativeCatalog).mockResolvedValue(emptyCatalog)
  vi.mocked(getAdminFinancialCatalog).mockResolvedValue(emptyFinancialCatalog)
  vi.mocked(getAdminSimulationCatalog).mockResolvedValue(emptySimulationCatalog)
  vi.mocked(getAdminMasterCatalog).mockResolvedValue({
    clusters: [], activities: [], structures: [], taxpayer_types: [], specialties: [], audits: [],
  })
  vi.mocked(getCompanyOnboardingCatalogs).mockResolvedValue({
    actividades_economicas: [{
      id: '11111111-1111-4111-8111-111111111111', codigo: 'C1410',
      nombre: 'Confección de prendas', sector: 'Manufactura', categoria: 'Textil',
    }],
    estructuras_societarias: [{
      id: '22222222-2222-4222-8222-222222222222', codigo: 'SAS',
      nombre: 'Sociedad por Acciones Simplificada', tipo_persona: 'JURIDICA',
    }],
    tipos_contribuyente: [{
      id: '33333333-3333-4333-8333-333333333333', codigo: 'SOCIEDAD_GENERAL',
      nombre: 'Sociedad régimen general', tipo_persona: 'JURIDICA', regimen_tributario: 'GENERAL',
    }],
    tipos_persona: [], regimenes_tributarios: [], provincias: [], opciones_booleanas: [],
  })
})

function renderScreen() {
  return render(
    <AdminDataProvider>
      <MemoryRouter>
        <AdminParametersScreen />
      </MemoryRouter>
    </AdminDataProvider>,
  )
}

describe('AdminParametersScreen', () => {
  it('persists a new industry cluster and refreshes the server catalog before closing', async () => {
    const saved = { id: 'db-cluster-1', codigo: 'AGRO_TEST', nombre: 'Agro de prueba', descripcion: '', activo: true }
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminMasterCatalogRecord).mockResolvedValue(saved)
    vi.mocked(getAdminMasterCatalog)
      .mockResolvedValueOnce({ clusters: [], activities: [], structures: [], taxpayer_types: [], specialties: [], audits: [] })
      .mockResolvedValueOnce({ clusters: [saved], activities: [], structures: [], taxpayer_types: [], specialties: [], audits: [] })
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Otros catálogos' }))
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'AGRO_TEST')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Agro de prueba')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(createAdminMasterCatalogRecord).toHaveBeenCalledWith('clusters', expect.objectContaining({
      codigo: 'AGRO_TEST', nombre: 'Agro de prueba', activo: true,
    })))
    expect(await screen.findByText('Agro de prueba')).toBeInTheDocument()
    expect(getAdminMasterCatalog).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the form open and reports a persistence failure instead of showing a local success', async () => {
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminMasterCatalogRecord).mockRejectedValue(new Error('No se pudo guardar en el servidor.'))
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Otros catálogos' }))
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'AGRO_FAIL')
    await user.type(within(dialog).getByLabelText('Nombre'), 'No persistido')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await within(dialog).findByText('No se pudo guardar en el servidor.')).toBeInTheDocument()
    expect(screen.queryByText('No persistido')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('updates an existing master catalog record using its server revision', async () => {
    const existing = {
      id: 'db-cluster-edit', codigo: 'AGRO_EDIT', nombre: 'Agro antes', descripcion: '', activo: true,
      updated_at: '2026-12-01T10:00:00+00:00',
    }
    const updated = { ...existing, nombre: 'Agro actualizado', updated_at: '2026-12-02T10:00:00+00:00' }
    vi.mocked(getAdminMasterCatalog)
      .mockResolvedValueOnce({ clusters: [existing], activities: [], structures: [], taxpayer_types: [], specialties: [], audits: [] })
      .mockResolvedValueOnce({ clusters: [updated], activities: [], structures: [], taxpayer_types: [], specialties: [], audits: [] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-12-01T18:00:00Z',
    })
    vi.mocked(updateAdminMasterCatalogRecord).mockResolvedValue(updated)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Otros catálogos' }))
    const row = await screen.findByRole('row', { name: /AGRO_EDIT/ })
    await user.click(within(row).getByRole('button', { name: 'Editar cluster de industria' }))
    const dialog = screen.getByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Nombre'))
    await user.type(within(dialog).getByLabelText('Nombre'), 'Agro actualizado')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(updateAdminMasterCatalogRecord).toHaveBeenCalledWith('clusters', 'db-cluster-edit', {
      codigo: 'AGRO_EDIT', nombre: 'Agro actualizado', descripcion: '', activo: true,
      expected_updated_at: '2026-12-01T10:00:00+00:00',
    }))
    expect(await screen.findByText('Agro actualizado')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the real actor for persisted parameter audit entries', async () => {
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue({
      ...emptyCatalog,
      audits: [{
        id: 'audit-real-1',
        usuario_id: 'actor-real-1',
        usuario_correo: 'qa.persona3.admin@example.com',
        tabla_afectada: 'regla_obligacion',
        registro_id: 'rule-real-1',
        accion: 'UPDATE',
        valores_anteriores: { descripcion: 'Antes' },
        valores_nuevos: { descripcion: 'Después', updated_at: '2026-11-24T12:00:00Z' },
        created_at: '2026-11-24T12:00:00Z',
      }],
    })
    renderScreen()

    expect(await screen.findByText('qa.persona3.admin@example.com')).toBeInTheDocument()
    expect(screen.queryByText('Emilio Pino')).not.toBeInTheDocument()
    expect(screen.getByText(/Se actualizó descripcion de regla de obligación/)).toBeInTheDocument()
  })

  it('uses persisted company catalogs for obligation rule relationships', async () => {
    vi.mocked(getAdminFinancialCatalog).mockResolvedValue({
      ...emptyFinancialCatalog,
      clusters: [{
        id: '44444444-4444-4444-8444-444444444444', codigo: 'SERVICIOS', nombre: 'Servicios',
        descripcion: null, activo: true,
      }] satisfies AdminFinancialCatalog['clusters'],
    })
    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')
    await waitFor(() => expect(getCompanyOnboardingCatalogs).toHaveBeenCalled())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Reglas de obligación')
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))

    const dialog = screen.getByRole('dialog')
    const taxpayer = within(dialog).getByLabelText('Tipo de contribuyente') as HTMLSelectElement
    const structure = within(dialog).getByLabelText('Estructura societaria') as HTMLSelectElement
    const activity = within(dialog).getByLabelText('Actividad económica') as HTMLSelectElement
    const cluster = within(dialog).getByLabelText('Cluster') as HTMLSelectElement
    expect(taxpayer.querySelector('option[value="33333333-3333-4333-8333-333333333333"]')).not.toBeNull()
    expect(structure.querySelector('option[value="22222222-2222-4222-8222-222222222222"]')).not.toBeNull()
    expect(activity.querySelector('option[value="11111111-1111-4111-8111-111111111111"]')).not.toBeNull()
    expect(cluster.querySelector('option[value="44444444-4444-4444-8444-444444444444"]')).not.toBeNull()
    expect(taxpayer.querySelector('option[value="tax-001"]')).toBeNull()
    expect(structure.querySelector('option[value="str-sas"]')).toBeNull()
    expect(activity.querySelector('option[value="act-001"]')).toBeNull()
    expect(cluster.querySelector('option[value="clu-serv"]')).toBeNull()
  })

  it('loads and creates a draft scenario through the database API with step-up', async () => {
    const existing = {
      id: 'scenario-db-1', codigo: 'SERVER_SCENARIO', nombre: 'Escenario persistido',
      categoria: 'FINANCIERO', descripcion: null, activo: false,
      estado_publicacion: 'BORRADOR' as const, publicable: false, variables: [], resultados: [],
    }
    const saved = { ...existing, id: 'scenario-db-2', codigo: 'ROADMAP_UI_SCENARIO', nombre: 'Escenario nuevo' }
    vi.mocked(getAdminSimulationCatalog)
      .mockResolvedValueOnce({ scenarios: [existing], audits: [] })
      .mockResolvedValueOnce({ scenarios: [saved, existing], audits: [] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminSimulationRecord).mockResolvedValue(saved)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Simulador' }))
    expect(await screen.findByText('Escenario persistido')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'ROADMAP_UI_SCENARIO')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Escenario nuevo')
    await user.selectOptions(within(dialog).getByLabelText('Categoría'), 'FINANCIERO')
    expect(within(dialog).getByLabelText('Publicar escenario')).not.toBeChecked()
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(createAdminSimulationRecord).toHaveBeenCalledTimes(1))
    expect(stepUpAdminAuthorization).toHaveBeenCalledWith('123456')
    expect(createAdminSimulationRecord).toHaveBeenCalledWith('scenarios', {
      codigo: 'ROADMAP_UI_SCENARIO', nombre: 'Escenario nuevo', categoria: 'FINANCIERO',
      descripcion: '', activo: false,
    })
    expect(await screen.findByText('Escenario nuevo')).toBeInTheDocument()
    expect(getAdminSimulationCatalog).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('edits a result without sending validation or revision fields from the browser', async () => {
    const result = {
      id: 'result-db-1', escenario_id: 'scenario-db-1', codigo: 'NET_RESULT', nombre: 'Resultado neto',
      descripcion: null, formula: 'AMOUNT * 2', formula_validada: true, tipo_resultado: 'MONEDA',
      unidad: 'USD', orden_visualizacion: 1, activo: true, version_formula: 4,
    }
    const scenario = {
      id: 'scenario-db-1', codigo: 'SERVER_SCENARIO', nombre: 'Escenario persistido',
      categoria: 'FINANCIERO', descripcion: null, activo: true, estado_publicacion: 'PUBLICADO' as const,
      publicable: true,
      variables: [{
        id: 'input-db-1', codigo: 'AMOUNT', nombre: 'Monto', tipo_dato: 'NUMERO', unidad: 'USD',
        valor_minimo: '0', valor_maximo: '1000', obligatoria: true, orden_visualizacion: 1, activo: true,
      }],
      resultados: [result],
    }
    const updated = { ...result, formula: 'AMOUNT * 3', version_formula: 5 }
    vi.mocked(getAdminSimulationCatalog)
      .mockResolvedValueOnce({ scenarios: [scenario], audits: [] })
      .mockResolvedValueOnce({ scenarios: [{ ...scenario, resultados: [updated] }], audits: [] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(updateAdminSimulationRecord).mockResolvedValue(updated)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Simulador' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Resultados de escenario')
    const row = await screen.findByRole('row', { name: /NET_RESULT/ })
    expect(within(row).getByText('4')).toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Editar resultado de escenario' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByLabelText('Fórmula válida')).not.toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Versión')).not.toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Fórmula'))
    await user.type(within(dialog).getByLabelText('Fórmula'), 'AMOUNT * 3')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(updateAdminSimulationRecord).toHaveBeenCalledTimes(1))
    expect(updateAdminSimulationRecord).toHaveBeenCalledWith('results', 'result-db-1', {
      escenario_id: 'scenario-db-1', codigo: 'NET_RESULT', nombre: 'Resultado neto',
      tipo_resultado: 'MONEDA', unidad: 'USD', descripcion: '', formula: 'AMOUNT * 3',
      orden_visualizacion: 1, activo: true,
    })
    expect(vi.mocked(updateAdminSimulationRecord).mock.calls[0]?.[2]).not.toHaveProperty('formula_validada')
    expect(vi.mocked(updateAdminSimulationRecord).mock.calls[0]?.[2]).not.toHaveProperty('version_formula')
    expect(await screen.findByText('5')).toBeInTheDocument()
  })

  it('does not fall back to seed scenarios when the server catalog fails and supports retry', async () => {
    vi.mocked(getAdminSimulationCatalog)
      .mockRejectedValueOnce(new Error('Catálogo de simulación no disponible'))
      .mockResolvedValueOnce(emptySimulationCatalog)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Simulador' }))

    expect(await screen.findByText('Catálogo de simulación no disponible')).toBeInTheDocument()
    expect(screen.getByText('No hay escenarios configurados.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar catálogo de simulación' })).toBeInTheDocument()
    expect(screen.queryByText('SIM_001')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar catálogo de simulación' }))
    await waitFor(() => expect(getAdminSimulationCatalog).toHaveBeenCalledTimes(2))
    expect(screen.getByText('No hay escenarios configurados.')).toBeInTheDocument()
  })

  it('does not show seed financial rows after an API failure and can retry', async () => {
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(emptyCatalog)
    vi.mocked(getAdminFinancialCatalog)
      .mockRejectedValueOnce(new Error('Catálogo financiero no disponible'))
      .mockResolvedValueOnce(emptyFinancialCatalog)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Indicadores' }))

    expect(await screen.findByText('Catálogo financiero no disponible')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reintentar catálogo financiero/ })).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Conceptos financieros')
    expect(screen.getByText('No hay datos financieros disponibles.')).toBeInTheDocument()
    expect(screen.queryByText('ACTIVO_CORRIENTE')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar catálogo financiero' }))
    await waitFor(() => expect(getAdminFinancialCatalog).toHaveBeenCalledTimes(2))
    expect(screen.getByText('No hay datos financieros disponibles.')).toBeInTheDocument()
  })

  it('requires step-up and creates a financial concept through the database API', async () => {
    const concept: AdminFinancialCatalog['concepts'][number] = {
      id: 'concept-db-1', codigo: 'DB_CONCEPT', nombre: 'Concepto de base', bloque: 'ACTIVO',
      descripcion: null, tipo_dato: 'NUMERICO', unidad: null, es_universal: false, obligatorio: false,
      regla_validacion: {}, orden_visualizacion: 0, activo: true,
      created_at: '2026-11-24T12:00:00Z', updated_at: '2026-11-24T12:00:00Z',
      created_by: null, updated_by: null,
    }
    const catalog = {
      ...emptyFinancialCatalog,
      concepts: [concept],
    }
    const saved = {
      ...concept,
      id: 'concept-db-2', codigo: 'ROADMAP_UI_CONCEPT', nombre: 'Concepto creado desde UI',
    }
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(emptyCatalog)
    vi.mocked(getAdminFinancialCatalog)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValueOnce({ ...catalog, concepts: [saved, ...catalog.concepts] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'],
      step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminFinancialRecord).mockResolvedValue(saved)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Indicadores' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Conceptos financieros')
    expect(await screen.findByText('Concepto de base')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'ROADMAP_UI_CONCEPT')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Concepto creado desde UI')
    await user.selectOptions(within(dialog).getByLabelText('Bloque'), 'ACTIVO')
    await user.selectOptions(within(dialog).getByLabelText('Tipo de dato'), 'NUMERICO')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(createAdminFinancialRecord).toHaveBeenCalledTimes(1))
    expect(stepUpAdminAuthorization).toHaveBeenCalledWith('123456')
    expect(createAdminFinancialRecord).toHaveBeenCalledWith('concepts', expect.objectContaining({
      codigo: 'ROADMAP_UI_CONCEPT', nombre: 'Concepto creado desde UI', bloque: 'ACTIVO', tipo_dato: 'NUMERICO',
      orden_visualizacion: 0,
      regla_validacion: {},
    }))
    expect(await screen.findByText('Concepto creado desde UI')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('updates indicator thresholds and maps the direction without exposing formula validation', async () => {
    const indicator: AdminFinancialCatalog['indicators'][number] = {
      id: 'indicator-db-1', codigo: 'EDITABLE_INDICATOR', nombre: 'Indicador editable',
      factor: 'LIQUIDEZ', descripcion: null,
      formula: 'ACTIVO_CORRIENTE / PASIVO_CORRIENTE', formula_validada: true,
      interpretacion: null, unidad: 'veces', fuente: null, fase: 'MVP', version_formula: '1.0',
      peso_salud_financiera: '0.5', umbral_bueno: '2', umbral_regular: '5',
      mejor_si_mayor: false, activo: true,
      created_at: '2026-11-24T12:00:00Z', updated_at: '2026-11-24T12:00:00Z',
      created_by: null, updated_by: null,
    }
    const updated = { ...indicator, umbral_bueno: '6', umbral_regular: '3', mejor_si_mayor: true }
    const catalog = { ...emptyFinancialCatalog, indicators: [indicator] }
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(emptyCatalog)
    vi.mocked(getAdminFinancialCatalog)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValueOnce({ ...catalog, indicators: [updated] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'],
      step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(updateAdminFinancialRecord).mockResolvedValue(updated)
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: 'Indicadores' }))
    const row = await screen.findByRole('row', { name: /EDITABLE_INDICATOR/ })
    await user.click(within(row).getByRole('button', { name: 'Editar indicador' }))
    const dialog = screen.getByRole('dialog')
    const direction = within(dialog).getByLabelText('Dirección del umbral')
    expect(direction).toHaveValue('MENOR')
    await user.clear(within(dialog).getByLabelText('Umbral bueno'))
    await user.type(within(dialog).getByLabelText('Umbral bueno'), '6')
    await user.clear(within(dialog).getByLabelText('Umbral regular'))
    await user.type(within(dialog).getByLabelText('Umbral regular'), '3')
    await user.selectOptions(direction, 'MAYOR')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(updateAdminFinancialRecord).toHaveBeenCalledTimes(1))
    expect(updateAdminFinancialRecord).toHaveBeenCalledWith('indicators', indicator.id, expect.objectContaining({
      umbral_bueno: 6,
      umbral_regular: 3,
      mejor_si_mayor: true,
    }))
    expect(vi.mocked(updateAdminFinancialRecord).mock.calls[0]?.[2]).not.toHaveProperty('formula_validada')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('uses the database catalog for the tax area and never falls back to seed rows on API errors', async () => {
    vi.mocked(getAdminNormativeCatalog)
      .mockRejectedValueOnce(new Error('Servicio no disponible'))
      .mockResolvedValueOnce(emptyCatalog)
    const user = userEvent.setup()
    renderScreen()

    expect(await screen.findByText('Servicio no disponible')).toBeInTheDocument()
    expect(screen.getByText('No hay datos tributarios disponibles.')).toBeInTheDocument()
    expect(screen.queryByText('RENTA_SOCIEDADES')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(getAdminNormativeCatalog).toHaveBeenCalledTimes(2))
    expect(screen.getByText('No hay datos tributarios disponibles.')).toBeInTheDocument()
  })

  it('requires TOTP, writes an obligation through the API, and reloads the database catalog', async () => {
    const initial = {
      ...emptyCatalog,
      obligations: [{
        id: 'obligation-db-1',
        codigo: 'DB_OBLIGATION',
        nombre: 'Obligación cargada desde la base',
        categoria: 'TRIBUTARIA',
        periodicidad: 'MENSUAL',
        usa_noveno_digito: false,
        permite_monto_estimado: false,
        activo: true,
      }],
    }
    const saved = {
      id: 'obligation-db-2',
      codigo: 'ROADMAP_FRONTEND_TEST',
      nombre: 'Obligación de prueba UI',
      categoria: 'TRIBUTARIA',
      periodicidad: 'MENSUAL',
      usa_noveno_digito: true,
      permite_monto_estimado: false,
      activo: true,
    }
    vi.mocked(getAdminNormativeCatalog)
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce({ ...initial, obligations: [saved, ...initial.obligations] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'],
      step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminNormativeRecord).mockResolvedValue(saved)

    const user = userEvent.setup()
    renderScreen()
    expect(await screen.findByText('Obligación cargada desde la base')).toBeInTheDocument()

    const entityFilter = screen.getByRole('combobox', { name: 'Categoría' })
    await user.selectOptions(entityFilter, 'Obligaciones')
    const pendingAnimationFrames: FrameRequestCallback[] = []
    const requestAnimationFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      pendingAnimationFrames.push(callback)
      return pendingAnimationFrames.length
    })
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    const codeField = within(dialog).getByLabelText('Código')
    await user.click(codeField)
    await user.keyboard('ROA')
    expect(pendingAnimationFrames).toHaveLength(1)
    act(() => pendingAnimationFrames.forEach((callback) => callback(performance.now())))
    await user.keyboard('DMAP_FRONTEND_TEST')
    requestAnimationFrame.mockRestore()
    expect(codeField).toHaveValue('ROADMAP_FRONTEND_TEST')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Obligación de prueba UI')
    await user.click(within(dialog).getByLabelText('Usa noveno dígito'))
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(createAdminNormativeRecord).toHaveBeenCalledTimes(1))
    expect(stepUpAdminAuthorization).toHaveBeenCalledWith('123456')
    expect(createAdminNormativeRecord).toHaveBeenCalledWith(
      'obligations',
      expect.objectContaining({
        codigo: 'ROADMAP_FRONTEND_TEST',
        nombre: 'Obligación de prueba UI',
      }),
    )
    expect(await screen.findByText('Obligación de prueba UI')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows draft rule status and submits it to review with step-up authorization', async () => {
    const draft = {
      id: 'rule-draft-1', obligacion_id: 'obligation-1', nombre: 'IVA de ejemplo',
      descripcion: 'Regla para contribuyentes que declaran IVA', prioridad: 1,
      vigente_desde: '2026-11-01', vigente_hasta: null, activo: true,
      estado_publicacion: 'BORRADOR', formula_fecha: 'SRI_NOVENO_DIGITO', formula_monto: null,
      requiere_contabilidad: null, requiere_declaracion_impuestos: true, requiere_agente_retencion: null,
    }
    const inReview = { ...draft, estado_publicacion: 'EN_REVISION' }
    vi.mocked(getAdminNormativeCatalog)
      .mockResolvedValueOnce({ ...emptyCatalog, rules: [draft] })
      .mockResolvedValueOnce({ ...emptyCatalog, rules: [inReview] })
    vi.mocked(submitAdminNormativeRuleReview).mockResolvedValue(inReview)
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    authorizationApi.getAdminAuthorization.mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: null,
    })
    const user = userEvent.setup()
    renderScreen()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Reglas de obligación')

    const row = await screen.findByRole('row', { name: /IVA de ejemplo/ })
    expect(within(row).getByText('Borrador')).toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Editar borrador de regla de obligación' }))
    const editDialog = screen.getByRole('dialog', { name: 'Editar borrador de regla de obligación' })
    expect(within(editDialog).getByLabelText('Vigente desde')).toHaveValue('2026-11-01')
    await user.click(within(editDialog).getByRole('button', { name: 'Cancelar' }))
    await user.click(within(row).getByRole('button', { name: 'Enviar regla a revisión' }))
    const dialog = screen.getByRole('dialog', { name: 'Enviar regla a revisión' })
    await user.type(within(dialog).getByLabelText('Qué debe revisarse'), 'Confirmar fuente normativa y fórmula vigente')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Enviar a revisión' }))

    await waitFor(() => expect(submitAdminNormativeRuleReview).toHaveBeenCalledWith('rule-draft-1', {
      motivo: 'Confirmar fuente normativa y fórmula vigente',
    }))
    expect(stepUpAdminAuthorization).toHaveBeenCalledWith('123456')
    expect(await screen.findByText('En revisión')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar regla a revisión' })).not.toBeInTheDocument()
  })

  it('reviews formulas separately and publishes a rule only after approval', async () => {
    const draft = {
      id: 'rule-workflow-1', obligacion_id: 'obligation-1', nombre: 'Regla con fecha',
      descripcion: 'Versión para revisar', prioridad: 1, vigente_desde: '2027-01-01',
      vigente_hasta: null, activo: true, estado_publicacion: 'BORRADOR',
      formula_fecha: 'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)', formula_monto: null,
      requiere_contabilidad: null, requiere_declaracion_impuestos: null, requiere_agente_retencion: null,
    }
    const inReview = { ...draft, estado_publicacion: 'EN_REVISION' }
    const approved = { ...inReview, revision_aprobada: true }
    const published = { ...approved, estado_publicacion: 'PUBLICADA' }
    vi.mocked(getAdminNormativeCatalog)
      .mockResolvedValueOnce({ ...emptyCatalog, rules: [draft] })
      .mockResolvedValueOnce({ ...emptyCatalog, rules: [inReview] })
      .mockResolvedValueOnce({ ...emptyCatalog, rules: [approved] })
      .mockResolvedValueOnce({ ...emptyCatalog, rules: [published] })
    vi.mocked(submitAdminNormativeRuleReview).mockResolvedValue(inReview)
    vi.mocked(reviewAdminNormativeRule).mockResolvedValue(approved)
    vi.mocked(publishAdminNormativeRule).mockResolvedValue(published)
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2099-10-02T18:00:00Z',
    })
    const user = userEvent.setup()
    renderScreen()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Reglas de obligación')
    const row = await screen.findByRole('row', { name: /Regla con fecha/ })

    await user.click(within(row).getByRole('button', { name: 'Enviar regla a revisión' }))
    let dialog = screen.getByRole('dialog', { name: 'Enviar regla a revisión' })
    await user.type(within(dialog).getByLabelText('Qué debe revisarse'), 'Revisar la fórmula de fecha')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Enviar a revisión' }))
    expect(await screen.findByText('En revisión')).toBeInTheDocument()

    let currentRow = await screen.findByRole('row', { name: /Regla con fecha/ })
    await user.click(within(currentRow).getByRole('button', { name: 'Revisar' }))
    dialog = screen.getByRole('dialog', { name: 'Revisar regla tributaria' })
    expect(within(dialog).getByLabelText('Confirmo que revisé la fórmula de fecha')).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Confirmo que revisé la fórmula de monto')).not.toBeInTheDocument()
    await user.click(within(dialog).getByLabelText('Confirmo que revisé la fórmula de fecha'))
    await user.type(within(dialog).getByLabelText('Motivo de la decisión'), 'Fecha comprobada con el calendario')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar revisión' }))
    await waitFor(() => expect(reviewAdminNormativeRule).toHaveBeenCalledWith('rule-workflow-1', {
      decision: 'APROBAR', formula_fecha_validada: true, formula_monto_validada: false,
      motivo: 'Fecha comprobada con el calendario',
    }))
    expect(await screen.findByRole('button', { name: 'Publicar' })).toBeInTheDocument()

    currentRow = await screen.findByRole('row', { name: /Regla con fecha/ })
    await user.click(within(currentRow).getByRole('button', { name: 'Publicar' }))
    dialog = screen.getByRole('dialog', { name: 'Publicar regla tributaria' })
    expect(within(dialog).queryByLabelText(/Confirmo que revisé/)).not.toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Motivo de la decisión'), 'Publicar desde la fecha aprobada')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Publicar regla' }))

    await waitFor(() => expect(publishAdminNormativeRule).toHaveBeenCalledWith('rule-workflow-1', {
      motivo: 'Publicar desde la fecha aprobada',
    }))
    currentRow = await screen.findByRole('row', { name: /Regla con fecha/ })
    expect(within(currentRow).getByText('Publicada')).toBeInTheDocument()
    expect(within(currentRow).queryByRole('button', { name: 'Revisar' })).not.toBeInTheDocument()
  })

  it('flags obligations that have no published application rule', async () => {
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue({
      ...emptyCatalog,
      obligations: [{
        id: 'obligation-no-rule', codigo: 'NO_RULE', nombre: 'Obligación sin cobertura',
        categoria: 'TRIBUTARIA', periodicidad: 'MENSUAL', estado_reglas: 'SIN_REGLA_PUBLICADA',
        activo: true,
      }],
    })
    const user = userEvent.setup()
    renderScreen()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Obligaciones')

    const row = await screen.findByRole('row', { name: /Obligación sin cobertura/ })
    expect(within(row).getByText('Sin regla publicada')).toBeInTheDocument()
  })

  it('shows validation and keeps the editor open when the server rejects a save', async () => {
    const initial = { ...emptyCatalog, obligations: [] }
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(initial)
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'],
      step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminNormativeRecord).mockRejectedValue(new Error('La fecha debe ser futura'))
    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'ROADMAP_FAIL')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Versión inválida')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('La fecha debe ser futura')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('reuses the active server step-up when retrying a failed save', async () => {
    const initial = { ...emptyCatalog, obligations: [] }
    const saved = {
      id: 'obligation-retry', codigo: 'RETRY_SAVE', nombre: 'Reintento seguro',
      categoria: 'TRIBUTARIA', periodicidad: 'MENSUAL', usa_noveno_digito: false,
      permite_monto_estimado: false, activo: true,
    }
    vi.mocked(getAdminNormativeCatalog)
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce({ ...initial, obligations: [saved] })
    authorizationApi.getAdminAuthorization
      .mockResolvedValueOnce({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: null })
      .mockResolvedValueOnce({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2099-10-02T18:00:00Z' })
    vi.mocked(stepUpAdminAuthorization)
      .mockResolvedValueOnce({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2099-10-02T18:00:00Z' })
      .mockRejectedValueOnce(new Error('El código de autenticación ya fue utilizado.'))
    vi.mocked(createAdminNormativeRecord)
      .mockRejectedValueOnce(new Error('La fecha debe ser futura'))
      .mockResolvedValueOnce(saved)

    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Obligaciones')
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'RETRY_SAVE')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Reintento seguro')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('La fecha debe ser futura')).toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Código de autenticación'))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(createAdminNormativeRecord).toHaveBeenCalledTimes(2))
    expect(authorizationApi.getAdminAuthorization).toHaveBeenCalledTimes(2)
    expect(stepUpAdminAuthorization).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Reintento seguro')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('requires a fresh MFA code when the server step-up has expired', async () => {
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue({ ...emptyCatalog, obligations: [] })
    authorizationApi.getAdminAuthorization.mockResolvedValue({
      permissions: ['ADMIN_ACCESS'], step_up_valid_until: null,
    })
    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'Obligaciones')
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'EXPIRED_STEP_UP')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Autorización vencida')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Ingresa un código de autenticación vigente para continuar.')).toBeInTheDocument()
    expect(stepUpAdminAuthorization).not.toHaveBeenCalled()
    expect(createAdminNormativeRecord).not.toHaveBeenCalled()
  })

  it('resets unsaved values when the editor is closed and reopened', async () => {
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(emptyCatalog)
    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')

    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    let dialog = screen.getByRole('dialog')
    const code = within(dialog).getByLabelText('Código')
    await user.type(code, 'CAMBIO_SIN_GUARDAR')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))

    dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Código')).toHaveValue('')
  })
})
