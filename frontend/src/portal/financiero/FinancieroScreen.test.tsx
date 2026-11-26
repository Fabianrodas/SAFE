import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMyFinancialRecords } from '@/api/public'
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
}))

describe('FinancieroScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
})
