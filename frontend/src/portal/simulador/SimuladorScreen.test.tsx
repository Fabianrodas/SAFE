import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, getMyFinancialRecords } from '@/api/public'
import {
  getCompanySimulations,
  getSimulationScenario,
  getSimulationScenarios,
  runCompanySimulation,
  type CompanySimulation,
  type CompanySimulationPage,
  type SimulationScenarioDetail,
} from '@/api/simulations'

const portal = vi.hoisted(() => ({ tour: false, loading: false }))

vi.mock('@/portal/PortalDataContext', async () => {
  const tour = await import('@/portal/tour/datos')
  return {
    usePortalData: () => ({
      empresaActiva: { id: 'company-1', nombre: 'Acme' },
      isReadOnlyTour: portal.tour,
      tourData: portal.tour ? tour : null,
      companyContextLoading: portal.loading,
      companyContextUnavailable: false,
    }),
  }
})
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyFinancialRecords: vi.fn(),
}))
vi.mock('@/api/simulations', () => ({
  getSimulationScenarios: vi.fn(),
  getSimulationScenario: vi.fn(),
  runCompanySimulation: vi.fn(),
  getCompanySimulations: vi.fn(),
}))

import { formatUSD } from '@/portal/financiero/formato'
import { SimuladorScreen } from './SimuladorScreen'

const ventas: SimulationScenarioDetail = {
  id: 'sc-ventas',
  codigo: 'AUMENTO_VENTAS',
  nombre: 'Aumento de ventas',
  categoria: 'FINANCIERO',
  descripcion: 'Proyecta el impacto de un incremento sostenido en ventas.',
  estado_publicacion: 'PUBLICADO',
  parametros_sistema: [],
  variables: [
    { id: 'v1', codigo: 'ingresosMensualesBase', nombre: 'Ingresos mensuales actuales', descripcion: null, tipo_dato: 'MONEDA', unidad: 'USD', valor_minimo: '0', valor_maximo: null, obligatoria: true, orden_visualizacion: 1 },
    { id: 'v2', codigo: 'incrementoPct', nombre: '% de incremento mensual de ventas', descripcion: null, tipo_dato: 'PORCENTAJE', unidad: '%', valor_minimo: '0', valor_maximo: '50', obligatoria: true, orden_visualizacion: 2 },
    { id: 'v3', codigo: 'pctCostoVariable', nombre: '% de costo variable', descripcion: 'Se sugiere según tu costo de ventas actual.', tipo_dato: 'PORCENTAJE', unidad: '%', valor_minimo: '0', valor_maximo: '100', obligatoria: true, orden_visualizacion: 3 },
  ],
  resultados: [],
} as unknown as SimulationScenarioDetail

const resultado: CompanySimulation = {
  id: 'sim-1',
  empresa_id: 'company-1',
  escenario_id: 'sc-ventas',
  codigo_escenario: 'AUMENTO_VENTAS',
  nombre_escenario: 'Aumento de ventas',
  categoria_escenario: 'FINANCIERO',
  created_at: '2026-11-08T10:00:00Z',
  completed_at: '2026-11-08T10:00:00Z',
  inputs: [],
  results: [
    { id: 'r1', codigo: 'IMPACTO_NETO', nombre: 'Impacto neto en utilidad', tipo_resultado: 'MONEDA', unidad: 'USD', value: '12345.5', formula_sha256: 'x', formula_validada: true, version_formula: 1, nivel_riesgo: null, explicacion: 'Ingreso adicional menos costo total.', recomendacion: null },
  ],
  baseline_comparison_status: 'NOT_CONFIGURED',
  baseline_comparison: null,
  parametros_sistema: [],
  base_financiera: null,
  disclaimer: 'Resultado informativo; no sustituye asesoría profesional.',
} as unknown as CompanySimulation

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/app/simulador']}>
      <Routes>
        <Route path="/app/simulador" element={<SimuladorScreen />} />
        <Route path="/app/simulador/:id" element={<p>Detalle abierto</p>} />
        <Route path="/app/plan" element={<p>Planes</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SimuladorScreen conectado al backend (D65)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    portal.tour = false
    portal.loading = false
    vi.mocked(getSimulationScenarios).mockResolvedValue([ventas])
    vi.mocked(getSimulationScenario).mockResolvedValue(ventas)
    vi.mocked(getCompanySimulations).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 } as CompanySimulationPage)
    vi.mocked(getMyFinancialRecords).mockResolvedValue([
      {
        id: 'rec-1', periodo: '2026-09-01', version: 1, estado: 'VIGENTE', observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '20000', COSTO_VENTAS: '8000' },
      },
    ] as never)
  })

  it('lista los escenarios publicados y prellena con el último registro real', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: /Aumento de ventas/ }))
    expect(await screen.findByLabelText('Ingresos mensuales actuales')).toHaveValue(20000)
    expect(screen.getByLabelText('% de costo variable')).toHaveValue(40)
    expect(screen.getByLabelText('% de incremento mensual de ventas')).toHaveValue(5)
    // La explicación vive solo en el icono de información, no repetida bajo el campo.
    expect(screen.queryByText('Se sugiere según tu costo de ventas actual.')).not.toBeInTheDocument()
    // Ya no se inventan niveles de riesgo en el navegador.
    expect(screen.queryByText(/Riesgo/)).not.toBeInTheDocument()
  })

  it('no usa un periodo abierto como base de una simulación', async () => {
    vi.mocked(getMyFinancialRecords).mockResolvedValue([
      {
        id: 'closed-record', periodo: '2026-10-01', version: 1, estado: 'VIGENTE', observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '20000', COSTO_VENTAS: '8000' }, periodo_cerrado: true,
      },
      {
        id: 'open-record', periodo: '2099-12-01', version: 1, estado: 'VIGENTE', observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '99000', COSTO_VENTAS: '0' }, periodo_cerrado: false,
      },
    ] as never)
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: /Aumento de ventas/ }))
    expect(await screen.findByLabelText('Ingresos mensuales actuales')).toHaveValue(20000)
  })

  it('espera el cierre antes de abrir un formulario y conserva un cero registrado', async () => {
    let completar!: (registros: never[]) => void
    vi.mocked(getMyFinancialRecords).mockReturnValue(new Promise((resolve) => { completar = resolve }) as never)
    renderScreen()

    const escenario = await screen.findByRole('button', { name: /Aumento de ventas/ })
    expect(screen.getByText(/Esperando el último cierre financiero/)).toBeInTheDocument()
    expect(escenario).toBeDisabled()

    completar([
      {
        id: 'rec-zero', periodo: '2026-10-01', version: 1, estado: 'VIGENTE', observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '0', COSTO_VENTAS: '0' }, periodo_cerrado: true,
      },
    ] as never[])
    await waitFor(() => expect(escenario).toBeEnabled())
    fireEvent.click(escenario)
    expect(await screen.findByLabelText('Ingresos mensuales actuales')).toHaveValue(0)
    expect(screen.getByLabelText('% de costo variable')).toHaveValue(0)
  })

  it('bloquea el escenario si no puede leer el cierre y permite reintentar', async () => {
    vi.mocked(getMyFinancialRecords)
      .mockRejectedValueOnce(new Error('Conexión interrumpida'))
      .mockResolvedValueOnce([] as never)
    renderScreen()

    const escenario = await screen.findByRole('button', { name: /Aumento de ventas/ })
    expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos revisar tus cierres/)
    expect(escenario).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(escenario).toBeEnabled())
    expect(getMyFinancialRecords).toHaveBeenCalledTimes(2)
  })

  it('pagina el historial y deja abrir una simulación posterior a la primera página', async () => {
    const firstPage = Array.from({ length: 10 }, (_, index) => ({
      ...resultado,
      id: `sim-${index + 1}`,
      nombre_escenario: `Escenario ${index + 1}`,
    })) as CompanySimulation[]
    const secondPage = [{ ...resultado, id: 'sim-11', nombre_escenario: 'Escenario 11' }] as CompanySimulation[]
    vi.mocked(getCompanySimulations).mockImplementation(async (_company, page) => (
      page === 1
        ? { items: firstPage, total: 11, page: 1, page_size: 10 }
        : { items: secondPage, total: 11, page: 2, page_size: 10 }
    ))
    renderScreen()

    expect(await screen.findByText('Escenario 10')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente página del historial' }))
    expect(await screen.findByText('Escenario 11')).toBeInTheDocument()
    expect(getCompanySimulations).toHaveBeenLastCalledWith('company-1', 2, 10)
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle' }))
    expect(await screen.findByText('Detalle abierto')).toBeInTheDocument()
  })

  it('ejecuta en el servidor, muestra sus resultados y recarga el historial', async () => {
    vi.mocked(runCompanySimulation).mockResolvedValue(resultado)
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: /Aumento de ventas/ }))
    await screen.findByLabelText('Ingresos mensuales actuales')
    vi.mocked(getCompanySimulations).mockResolvedValue({ items: [resultado], total: 1, page: 1, page_size: 10 })
    fireEvent.click(screen.getByRole('button', { name: 'Ejecutar simulación' }))

    await waitFor(() => expect(runCompanySimulation).toHaveBeenCalledWith(
      'company-1', 'sc-ventas', { ingresosMensualesBase: 20000, incrementoPct: 5, pctCostoVariable: 40 }, 'rec-1',
    ))
    const card = await screen.findByRole('article', { name: 'Impacto neto en utilidad' })
    expect(within(card).getByText(formatUSD(12345.5))).toBeInTheDocument()
    expect(screen.getByText('Ingreso adicional menos costo total.')).toBeInTheDocument()
    expect(screen.getByText(/no sustituye asesoría profesional/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Nueva simulación' }))
    const history = await screen.findByRole('region', { name: 'Historial de simulaciones' })
    fireEvent.click(within(history).getByRole('button', { name: 'Ver detalle' }))
    expect(await screen.findByText('Detalle abierto')).toBeInTheDocument()
  })

  it('valida rangos antes de enviar y muestra errores del servidor sin perder el formulario', async () => {
    vi.mocked(runCompanySimulation).mockImplementation(
      () => Promise.reject(new ApiRequestError('Revisa los valores.', 'SIMULATION_INPUT_INVALID', 422)),
    )
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: /Aumento de ventas/ }))
    const pct = await screen.findByLabelText('% de incremento mensual de ventas')
    fireEvent.change(pct, { target: { value: '80' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ejecutar simulación' }))
    expect(await screen.findByText(/entre 0 y 50/)).toBeInTheDocument()
    expect(runCompanySimulation).not.toHaveBeenCalled()

    fireEvent.change(pct, { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ejecutar simulación' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa los valores.')
    expect(screen.getByLabelText('% de incremento mensual de ventas')).toHaveValue(10)
  })

  it('informa cuando el plan no incluye el simulador', async () => {
    vi.mocked(getSimulationScenarios).mockImplementation(
      () => Promise.reject(new ApiRequestError('Sin módulo', 'SIMULATION_MODULE_FORBIDDEN', 403)),
    )
    renderScreen()
    expect(await screen.findByText(/Tu plan no incluye el simulador/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver planes' }))
    expect(await screen.findByText('Planes')).toBeInTheDocument()
  })

  it('muestra el catálogo vacío y permite reintentar un error de carga', async () => {
    vi.mocked(getSimulationScenarios)
      .mockImplementationOnce(() => Promise.reject(new ApiRequestError('Caído', 'SERVICE_UNAVAILABLE', 503)))
      .mockResolvedValueOnce([])
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(/Todavía no hay escenarios publicados/)).toBeInTheDocument()
  })

  it('en Tour muestra variables ficticias bloqueadas sin consultar la API', () => {
    portal.tour = true
    renderScreen()
    expect(screen.getByRole('heading', { name: 'Aumento de ventas' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Aumento de ventas/ }))
    const ingresos = screen.getByLabelText('Ingresos mensuales actuales')
    expect(ingresos).toHaveValue(48200)
    expect(ingresos).toBeDisabled()
    expect(screen.getByText(/son ficticios/i)).toBeInTheDocument()
    expect(screen.queryByText(/registra tu empresa/i)).not.toBeInTheDocument()
    expect(getSimulationScenarios).not.toHaveBeenCalled()
    expect(getCompanySimulations).not.toHaveBeenCalled()
    expect(getMyFinancialRecords).not.toHaveBeenCalled()
    expect(getSimulationScenario).not.toHaveBeenCalled()
    expect(runCompanySimulation).not.toHaveBeenCalled()
  })

  it('elige las condiciones de contratación por su nombre y las envía como números', async () => {
    const variable = (codigo: string, nombre: string, minimo: string, maximo: string) => ({
      id: codigo, codigo, nombre, descripcion: null, tipo_dato: 'NUMERO', unidad: null,
      valor_minimo: minimo, valor_maximo: maximo, obligatoria: true, orden_visualizacion: 1,
    })
    const contratacion = {
      ...ventas, id: 'sc-contratar', codigo: 'CONTRATACION_PERSONAL', nombre: 'Contratación de personal',
      parametros_sistema: [{ codigo: 'SBU_VIGENTE', nombre: 'SBU', valor: '482', unidad: 'USD', fuente: 'https://x', vigente_desde: null, vigente_hasta: null }],
      variables: [
        variable('aporteAsumidoEmpresa', 'Aporte personal al IESS', '0', '1'),
        variable('inicioEnMeses', 'Mes de ingreso', '1', '12'),
        variable('reparteUtilidades', '¿Tu empresa reparte utilidades?', '0', '1'),
      ],
    } as unknown as SimulationScenarioDetail
    vi.mocked(getSimulationScenarios).mockResolvedValue([contratacion])
    vi.mocked(getSimulationScenario).mockResolvedValue(contratacion)
    vi.mocked(runCompanySimulation).mockResolvedValue(resultado)
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: /Contratación de personal/ }))
    const aporte = await screen.findByRole('combobox', { name: 'Aporte personal al IESS' })
    expect(aporte).toHaveDisplayValue('Se descuenta al colaborador')
    expect(screen.getByRole('combobox', { name: '¿Tu empresa reparte utilidades?' })).toHaveDisplayValue('No')
    fireEvent.change(aporte, { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ejecutar simulación' }))
    await waitFor(() => expect(runCompanySimulation).toHaveBeenCalledWith(
      'company-1', 'sc-contratar', { aporteAsumidoEmpresa: 1, inicioEnMeses: 1, reparteUtilidades: 0 },
    ))
  })
})
