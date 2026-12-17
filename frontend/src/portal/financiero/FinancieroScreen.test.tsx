import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyFinancialPeriodView, getMyFinancialRecords } from '@/api/public'
import { registrosFinancierosSemilla } from '@/portal/data/semilla-portal'
import { FinancieroScreen } from './FinancieroScreen'

const portal = vi.hoisted(() => ({ tour: false, records: {} as Record<string, never[]> }))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: portal.tour ? 'emp-1' : 'company-1', nombre: portal.tour ? 'Textiles Andina S.A.' : 'QA Uno' },
    registrosFinancieros: portal.tour ? portal.records : {},
    isReadOnlyTour: portal.tour,
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyFinancialRecords: vi.fn(),
  getCompanyFinancialPeriodView: vi.fn(),
}))

describe('FinancieroScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(getCompanyFinancialPeriodView).mockRejectedValue(new Error('sin datos'))
    portal.tour = false
    portal.records = registrosFinancierosSemilla as unknown as Record<string, never[]>
    vi.mocked(getMyFinancialRecords).mockResolvedValue([])
  })

  it('does not show the empty-period message while loading failed', async () => {
    vi.mocked(getMyFinancialRecords)
      .mockRejectedValueOnce(new Error('DATABASE_UNAVAILABLE'))
      .mockResolvedValueOnce([])
    render(<MemoryRouter><FinancieroScreen /></MemoryRouter>)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los periodos financieros.')
    expect(screen.queryByText('Aún no hay periodos cargados para esta empresa.')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(getMyFinancialRecords).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Aún no hay periodos cargados para esta empresa.')).toBeInTheDocument()
  })

  it('uses referential periods in Tour without requesting real records or showing an error', () => {
    portal.tour = true
    render(<MemoryRouter><FinancieroScreen /></MemoryRouter>)

    expect(screen.getByText('Periodos cargados')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(getMyFinancialRecords).not.toHaveBeenCalled()
  })

  it('en MAT oculta la cifra incompleta y dice qué meses faltan', async () => {
    localStorage.setItem('safe.portal.vista', 'MAT')
    vi.mocked(getMyFinancialRecords).mockResolvedValue([{
      id: 'closed', empresa_id: 'company-1', periodo: '2026-11-01', version: 1,
      revision_borrador: 1, estado: 'VIGENTE', cluster: 'SERVICIOS', utilidad_neta: '900.00',
      descuadre_balance: '0.00', balance_cuadrado: true, observaciones: null,
      valores: { INGRESOS_OPERACIONALES: '900.00', EFECTIVO: '1000.00', CAPITAL_SOCIAL: '1000.00' },
      periodo_cerrado: true, sin_actividad: false, cierre_completo: true, calidad_datos: 'CIERRE_CONFIRMADO',
    }])
    vi.mocked(getCompanyFinancialPeriodView).mockResolvedValue({
      vista: 'MAT',
      actual: { desde: '2025-12-01', hasta: '2026-11-01', disponible: false, meses_faltantes: ['2025-12-01'], valores: {} },
      referencia: { desde: '2024-12-01', hasta: '2025-11-01', disponible: false, meses_faltantes: ['2024-12-01'], valores: {} },
      montos: [{ codigo: 'INGRESOS', mejor_si_mayor: true, actual: null, anterior: null, variacion: null, variacion_porcentual: null }],
      indicadores: [],
    })
    render(<MemoryRouter><FinancieroScreen /></MemoryRouter>)

    expect(await screen.findByText('Te falta 1 mes para ver el MAT: dic 2025.')).toBeInTheDocument()
    expect(getCompanyFinancialPeriodView).toHaveBeenCalledWith('company-1', 'MAT', '2026-11-01', undefined)
    expect(screen.getByRole('heading', { name: 'Ingresos MAT' }).closest('article')).toHaveTextContent('Sin datos')
  })

  it('excludes records from an open period from the latest financial KPI', async () => {
    vi.mocked(getMyFinancialRecords).mockResolvedValue([
      {
        id: 'closed', empresa_id: 'company-1', periodo: '2026-11-01', version: 1,
        revision_borrador: 1, estado: 'VIGENTE', cluster: 'SERVICIOS', utilidad_neta: '900.00',
        descuadre_balance: '0.00', balance_cuadrado: true, observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '900.00', EFECTIVO: '1000.00', CAPITAL_SOCIAL: '1000.00' },
        periodo_cerrado: true, sin_actividad: false, cierre_completo: true, calidad_datos: 'CIERRE_CONFIRMADO',
      },
      {
        id: 'legacy-incomplete', empresa_id: 'company-1', periodo: '2026-10-01', version: 1,
        revision_borrador: 1, estado: 'VIGENTE', cluster: 'SERVICIOS', utilidad_neta: '50000.00',
        descuadre_balance: '0.00', balance_cuadrado: true, observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '50000.00', EFECTIVO: '1000.00' },
        periodo_cerrado: true, sin_actividad: false, cierre_completo: false, calidad_datos: 'CIERRE_INCOMPLETO',
      },
      {
        id: 'open', empresa_id: 'company-1', periodo: '2099-12-01', version: 1,
        revision_borrador: 1, estado: 'VIGENTE', cluster: 'SERVICIOS', utilidad_neta: '99000.00',
        descuadre_balance: '0.00', balance_cuadrado: true, observaciones: null,
        valores: { INGRESOS_OPERACIONALES: '99000.00', EFECTIVO: '1000.00', CAPITAL_SOCIAL: '1000.00' },
        periodo_cerrado: false, sin_actividad: false, calidad_datos: 'PERIODO_ABIERTO',
      },
    ])
    render(<MemoryRouter><FinancieroScreen /></MemoryRouter>)

    const incomeKpi = (await screen.findByText('Ingresos del último periodo')).closest('li')
    expect(await screen.findByText('Noviembre de 2026')).toBeInTheDocument()
    expect(incomeKpi).toHaveTextContent(/noviembre de 2026/i)
    expect(incomeKpi).not.toHaveTextContent('99.000')
    expect(screen.getByText('Periodo abierto')).toBeInTheDocument()
    const legacyRow = screen.getByText('Octubre de 2026').closest('tr')
    expect(legacyRow).toHaveTextContent('Datos incompletos')
    expect(incomeKpi).not.toHaveTextContent('50.000')
  })
})
