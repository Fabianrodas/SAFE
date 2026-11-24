import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMyFinancialRecords } from '@/api/public'
import { FinancieroScreen } from './FinancieroScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-1', nombre: 'QA Uno' },
    registrosFinancieros: {},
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
})
