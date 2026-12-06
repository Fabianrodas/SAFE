import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, getMySubscription, type MySubscription } from '@/api/public'
import { SuscripcionResumen } from './SuscripcionResumen'

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMySubscription: vi.fn(),
}))

const corporativo: MySubscription = {
  estado: 'ACTIVA',
  fecha_inicio: '2026-10-01',
  fecha_fin: null,
  proxima_renovacion: '2026-12-01',
  renovacion_automatica: true,
  fecha_cancelacion: null,
  plan: { codigo: 'CORPORATIVO', nombre: 'Plan Corporativo', precio_mensual: '99.00', moneda: 'USD', dias_prueba: 0 },
  proximo_plan: null,
  cambio_plan_efectivo_en: null,
  has_entitlements: true,
} as MySubscription

const auth = vi.hoisted(() => ({ user: null as { role: string; onboardingPlanCode?: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))

function renderCard(props: { tour?: boolean } = {}) {
  return render(<MemoryRouter><SuscripcionResumen modoTour={props.tour ?? false} /></MemoryRouter>)
}

// Antes la tarjeta mostraba un plan y una fecha de ejemplo fijos para todas las empresas.
describe('SuscripcionResumen', () => {
  beforeEach(() => {
    vi.mocked(getMySubscription).mockReset()
    auth.user = null
  })

  it('muestra el plan y la renovación reales de la cuenta', async () => {
    vi.mocked(getMySubscription).mockResolvedValue(corporativo)
    renderCard()
    expect(await screen.findByText('Plan Corporativo')).toBeInTheDocument()
    expect(screen.getByText('1 dic 2026')).toBeInTheDocument()
    expect(screen.queryByText(/Crecimiento/)).not.toBeInTheDocument()
  })

  it('explica cuando no hay renovación programada', async () => {
    vi.mocked(getMySubscription).mockResolvedValue({ ...corporativo, estado: 'CANCELADA', proxima_renovacion: null, renovacion_automatica: false })
    renderCard()
    expect(await screen.findByText('Sin renovación programada')).toBeInTheDocument()
  })

  it('indica cuando la cuenta aún no tiene suscripción', async () => {
    vi.mocked(getMySubscription).mockRejectedValue(new ApiRequestError('Sin suscripción', 'SUBSCRIPTION_NOT_FOUND', 404))
    renderCard()
    expect(await screen.findByText('Sin suscripción activa')).toBeInTheDocument()
  })

  it('muestra el plan de onboarding como simulado y sin facturación real', () => {
    auth.user = { role: 'EMPRESA', onboardingPlanCode: 'CRECIMIENTO' }
    vi.mocked(getMySubscription).mockRejectedValue(new ApiRequestError('Sin suscripción', 'SUBSCRIPTION_NOT_FOUND', 404))
    renderCard()
    expect(screen.getByText(/Plan Crecimiento · inicio simulado/)).toBeInTheDocument()
    expect(screen.getByText(/compra simulada/i)).toBeInTheDocument()
    expect(screen.queryByText('Sin suscripción activa')).not.toBeInTheDocument()
    expect(getMySubscription).not.toHaveBeenCalled()
  })

  it('permite reintentar si la consulta falla', async () => {
    vi.mocked(getMySubscription)
      .mockRejectedValueOnce(new ApiRequestError('Caído', 'SERVICE_UNAVAILABLE', 503))
      .mockResolvedValueOnce(corporativo)
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Plan Corporativo')).toBeInTheDocument()
  })

  it('en Tour no consulta la API ni muestra datos de una cuenta', () => {
    renderCard({ tour: true })
    expect(screen.getByText(/modo Tour/i)).toBeInTheDocument()
    expect(getMySubscription).not.toHaveBeenCalled()
  })

  it('avisa que administrar el plan no está disponible en Tour', () => {
    renderCard({ tour: true })
    fireEvent.click(screen.getByRole('button', { name: 'Administrar plan' }))
    expect(screen.getByRole('status')).toHaveTextContent('No disponible en modo Tour.')
  })
})
