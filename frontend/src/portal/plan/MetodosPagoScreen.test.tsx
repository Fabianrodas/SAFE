import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getPaymentMethods } from '@/api/public'
import { MetodosPagoScreen } from './MetodosPagoScreen'

const auth = vi.hoisted(() => ({ user: { role: 'EMPRESA', onboardingPlanCode: 'CRECIMIENTO' as string | undefined } }))
const subscriptionState = vi.hoisted(() => ({ result: { billingMode: 'SIMULATED', loading: false, error: false, reload: vi.fn() } }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('./useMySubscription', () => ({ useMySubscription: () => subscriptionState.result }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getPaymentMethods: vi.fn(),
}))

describe('MetodosPagoScreen', () => {
  beforeEach(() => vi.mocked(getPaymentMethods).mockReset())

  it('explica que el plan simulado no tiene métodos de pago reales', () => {
    render(<MemoryRouter><MetodosPagoScreen /></MemoryRouter>)

    expect(screen.getByText(/compra simulada/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar método' })).not.toBeInTheDocument()
    expect(getPaymentMethods).not.toHaveBeenCalled()
  })

  it('no ofrece capturar un método de pago cuando la cuenta no tiene suscripción', () => {
    auth.user = { role: 'EMPRESA', onboardingPlanCode: undefined }
    subscriptionState.result = { billingMode: 'NO_SUBSCRIPTION', loading: false, error: false, reload: vi.fn() }

    render(<MemoryRouter><MetodosPagoScreen /></MemoryRouter>)

    expect(screen.getByText(/todavía no tiene una suscripción/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar método' })).not.toBeInTheDocument()
    expect(getPaymentMethods).not.toHaveBeenCalled()
  })
})
