import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, getMySubscription, type MySubscription } from '@/api/public'
import { useMySubscription } from './useMySubscription'

const auth = vi.hoisted(() => ({ user: null as { role: string; correo?: string; onboardingPlanCode?: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMySubscription: vi.fn(),
}))

describe('useMySubscription', () => {
  beforeEach(() => {
    auth.user = null
    vi.mocked(getMySubscription).mockReset()
  })

  it('reconoce el plan de onboarding como simulado sin consultar facturación', async () => {
    auth.user = { role: 'EMPRESA', onboardingPlanCode: 'CRECIMIENTO' }

    const { result } = renderHook(() => useMySubscription())

    await waitFor(() => expect(result.current.billingMode).toBe('SIMULATED'))
    expect(result.current.subscription).toBeNull()
    expect(result.current.error).toBe(false)
    expect(getMySubscription).not.toHaveBeenCalled()
  })

  it('clasifica la respuesta SUBSCRIPTION_NOT_FOUND como una cuenta sin suscripción', async () => {
    vi.mocked(getMySubscription).mockRejectedValue(new ApiRequestError('Sin suscripción', 'SUBSCRIPTION_NOT_FOUND', 404))

    const { result } = renderHook(() => useMySubscription())

    await waitFor(() => expect(result.current.billingMode).toBe('NO_SUBSCRIPTION'))
    expect(result.current.error).toBe(false)
    expect(result.current.subscription).toBeNull()
  })

  it('no reutiliza la consulta de otra cuenta ni deja que una respuesta anterior reemplace la actual', async () => {
    const resolve: Array<(value: MySubscription) => void> = []
    vi.mocked(getMySubscription).mockImplementation(() => new Promise((done) => resolve.push(done)))
    auth.user = { role: 'EMPRESA', correo: 'a@safe.ec' }
    const { result, rerender } = renderHook(() => useMySubscription())
    await waitFor(() => expect(getMySubscription).toHaveBeenCalledTimes(1))

    auth.user = { role: 'EMPRESA', correo: 'b@safe.ec' }
    rerender()
    await waitFor(() => expect(getMySubscription).toHaveBeenCalledTimes(2))

    const subscription = (name: string) => ({
      estado: 'ACTIVA', fecha_inicio: '2026-01-01', fecha_fin: null, proxima_renovacion: null,
      renovacion_automatica: false, fecha_cancelacion: null,
      plan: { codigo: 'ESENCIAL', nombre: name, precio_mensual: '10', moneda: 'USD', dias_prueba: 0 },
      proximo_plan: null, cambio_plan_efectivo_en: null, has_entitlements: true,
    }) as MySubscription
    resolve[1](subscription('Cuenta B'))
    await waitFor(() => expect(result.current.subscription?.plan.nombre).toBe('Cuenta B'))
    resolve[0](subscription('Cuenta A'))
    await waitFor(() => expect(result.current.subscription?.plan.nombre).toBe('Cuenta B'))
  })
})
