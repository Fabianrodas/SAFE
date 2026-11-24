import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyFinancialIndicatorHistory, getMyFinancialRecords } from '@/api/public'
import { IndicadoresScreen } from './IndicadoresScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-1', nombre: 'QA Uno' },
    registrosFinancieros: {},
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
}))

describe('IndicadoresScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
})
