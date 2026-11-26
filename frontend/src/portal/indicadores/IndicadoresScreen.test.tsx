import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyFinancialIndicatorHistory, getCompanyFinancialIndicators, getCompanyFinancialRecordComparison, getMyFinancialRecords } from '@/api/public'
import { registrosFinancierosSemilla } from '@/portal/data/semilla-portal'
import { IndicadoresScreen } from './IndicadoresScreen'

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

vi.mock('./useIndicadoresPrincipales', () => ({
  useIndicadoresPrincipales: () => ({ codigos: [] }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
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
})
