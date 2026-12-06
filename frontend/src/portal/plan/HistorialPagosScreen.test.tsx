import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, getMyPayments, getMySubscription, getPaymentMethods } from '@/api/public'
import { HistorialPagosScreen } from './HistorialPagosScreen'

const auth = vi.hoisted(() => ({ user: null as { role: string; onboardingPlanCode?: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ planActivoCodigo: 'CRECIMIENTO' }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyPayments: vi.fn(),
  getMySubscription: vi.fn(),
  getPaymentMethods: vi.fn(),
}))

describe('HistorialPagosScreen', () => {
  beforeEach(() => {
    auth.user = { role: 'EMPRESA', onboardingPlanCode: 'CRECIMIENTO' }
    vi.mocked(getMyPayments).mockResolvedValue([])
    vi.mocked(getMySubscription).mockReset()
    vi.mocked(getPaymentMethods).mockReset()
  })

  it('explica que el plan de inicio no tiene pagos ni método real y no consulta esos endpoints', async () => {
    render(<MemoryRouter><HistorialPagosScreen /></MemoryRouter>)

    expect(await screen.findByText(/la compra fue simulada/i)).toBeInTheDocument()
    expect(screen.getByText('Sin pagos registrados.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(getMySubscription).not.toHaveBeenCalled()
    expect(getPaymentMethods).not.toHaveBeenCalled()
  })

  it('trata una cuenta sin suscripción como estado esperado y no inventa un próximo cobro', async () => {
    auth.user = { role: 'EMPRESA' }
    vi.mocked(getMySubscription).mockRejectedValue(new ApiRequestError('Sin suscripción', 'SUBSCRIPTION_NOT_FOUND', 404))
    vi.mocked(getPaymentMethods).mockResolvedValue([])

    render(<MemoryRouter><HistorialPagosScreen /></MemoryRouter>)

    expect(await screen.findByText(/no hay una renovación programada/i)).toBeInTheDocument()
    expect(screen.queryByText('$0,00')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(getPaymentMethods).not.toHaveBeenCalled()
  })
})
