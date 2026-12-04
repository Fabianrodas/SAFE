import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyDiagnostic, getCompanyFinancialIndicatorHistory, getCompanyFinancialIndicators, getCompanyFinancialRecordComparison, getMyFinancialRecords } from '@/api/public'
import { registrosFinancierosSemilla } from '@/portal/data/semilla-portal'
import { IndicadoresScreen } from './IndicadoresScreen'

const portal = vi.hoisted(() => ({ tour: false, records: {} as Record<string, never[]>, principales: [] as string[] }))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: portal.tour ? 'emp-1' : 'company-1', nombre: portal.tour ? 'Textiles Andina S.A.' : 'QA Uno' },
    registrosFinancieros: portal.tour ? portal.records : {},
    isReadOnlyTour: portal.tour,
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

vi.mock('./useIndicadoresPrincipales', () => ({
  useIndicadoresPrincipales: () => ({ codigos: portal.principales }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCompanyDiagnostic: vi.fn(),
  getMyFinancialRecords: vi.fn(),
  getCompanyFinancialIndicatorHistory: vi.fn(),
  getCompanyFinancialIndicators: vi.fn(),
  getCompanyFinancialRecordComparison: vi.fn(),
}))

describe('IndicadoresScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    portal.tour = false
    portal.records = registrosFinancierosSemilla as unknown as Record<string, never[]>
    portal.principales = []
    vi.mocked(getCompanyDiagnostic).mockRejectedValue(new Error('No hay diagnóstico para esta prueba'))
    vi.mocked(getMyFinancialRecords).mockResolvedValue([])
    vi.mocked(getCompanyFinancialIndicatorHistory).mockResolvedValue([])
    vi.mocked(getCompanyFinancialIndicators).mockResolvedValue([])
    vi.mocked(getCompanyFinancialRecordComparison).mockResolvedValue({} as never)
  })

  it('shows a retryable error instead of claiming there are no periods', async () => {
    vi.mocked(getMyFinancialRecords)
      .mockRejectedValueOnce(new Error('DATABASE_UNAVAILABLE'))
      .mockResolvedValueOnce([])
    vi.mocked(getCompanyFinancialIndicatorHistory).mockResolvedValue([])
    render(<MemoryRouter><IndicadoresScreen /></MemoryRouter>)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los periodos financieros.')
    expect(screen.queryByText(/todavía no tiene periodos financieros cargados/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(getMyFinancialRecords).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/todavía no tiene periodos financieros cargados/i)).toBeInTheDocument()
  })

  it('uses the local financial seed in Tour without saved-data errors or API requests', () => {
    portal.tour = true
    render(<MemoryRouter><IndicadoresScreen /></MemoryRouter>)

    expect(screen.getByText(/Periodo analizado: julio de 2026/i)).toBeInTheDocument()
    expect(screen.getByText('Salud financiera')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(getMyFinancialRecords).not.toHaveBeenCalled()
    expect(getCompanyFinancialIndicatorHistory).not.toHaveBeenCalled()
    expect(getCompanyFinancialIndicators).not.toHaveBeenCalled()
    expect(getCompanyFinancialRecordComparison).not.toHaveBeenCalled()
  })

  it('muestra un indicador sectorial guardado aunque el catálogo local no lo conozca', async () => {
    const recordId = '00000000-0000-4000-8000-000000000003'
    portal.principales = ['SECTOR_CAJA']
    vi.mocked(getMyFinancialRecords).mockResolvedValue([{
      id: recordId,
      empresa_id: 'company-1',
      periodo: '2026-10-01',
      version: 1,
      estado: 'VIGENTE',
      cluster: 'TRANSPORTE',
      utilidad_neta: '0',
      descuadre_balance: '0',
      balance_cuadrado: true,
      observaciones: null,
      valores: {},
      periodo_cerrado: true,
      sin_actividad: false,
      cierre_completo: true,
      calidad_datos: 'CIERRE_CONFIRMADO',
    }])
    vi.mocked(getCompanyFinancialIndicators).mockResolvedValue([{
      id: 'indicator-result-2',
      registro_financiero_id: recordId,
      codigo: 'SECTOR_CAJA',
      factor: 'LIQUIDEZ',
      nombre: 'Liquidez propia del sector',
      descripcion: 'Efectivo frente a gastos.',
      unidad: 'VECES',
      valor: '2.5',
      semaforo: 'VERDE',
      estado_calculo: 'CALCULADO',
      version_formula: '2.0',
      formula: 'EFECTIVO / GASTOS_OPERATIVOS',
      magnitudes: [],
      umbral_bueno: '2',
      umbral_regular: '1',
      mejor_si_mayor: true,
      metadata_snapshot_completa: true,
      fecha_corte: '2026-10-01',
    }])

    render(<MemoryRouter><IndicadoresScreen /></MemoryRouter>)

    await waitFor(() => expect(getCompanyFinancialIndicators).toHaveBeenCalledWith('company-1', recordId))
    expect(screen.getByRole('heading', { name: 'Liquidez propia del sector' })).toBeInTheDocument()
    expect(screen.getByText('2,50 veces')).toBeInTheDocument()
    expect(screen.getByText('Regla usada · v2.0')).toBeInTheDocument()
  })
})
