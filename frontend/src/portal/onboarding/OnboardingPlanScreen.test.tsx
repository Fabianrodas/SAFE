import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { AuthUser } from '@/auth/AuthContext'
import { simulateCompanyCheckout } from '@/api/public'

const auth = vi.hoisted(() => ({ user: null as AuthUser | null, updateUser: vi.fn() }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  simulateCompanyCheckout: vi.fn(),
}))

import { OnboardingPlanScreen } from './OnboardingPlanScreen'

function Location() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname}</p>
}

describe('OnboardingPlanScreen', () => {
  beforeEach(() => {
    sessionStorage.clear()
    auth.user = { role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec', telefono: '', pais: '', ciudad: '', iniciales: 'AP', mfaHabilitado: false, onboardingState: 'PENDIENTE_PLAN' }
    auth.updateUser.mockReset()
    vi.mocked(simulateCompanyCheckout).mockReset().mockResolvedValue({ estado: 'PENDIENTE_EMPRESA', plan_codigo: 'ESENCIAL', pago_simulado: true, tour_completado_en: null, empresa_id: null })
  })

  it('declara que el proceso es de muestra y pasa al registro sin solicitar tarjeta', async () => {
    render(
      <MemoryRouter initialEntries={['/app/onboarding/plan']}>
        <Location />
        <Routes>
          <Route path="/app/onboarding/plan" element={<OnboardingPlanScreen />} />
          <Route path="/app/empresa/registrar" element={<p>Registro empresa</p>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText(/no se realizará ningún cobro/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Plan Esencial/i }))
    fireEvent.click(screen.getByRole('button', { name: /Continuar con Esencial/i }))
    expect(screen.getByText(/no ingreses datos de tarjeta/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Simular compra' }))
    await waitFor(() => expect(screen.getByText('Registro empresa')).toBeInTheDocument())
    expect(simulateCompanyCheckout).toHaveBeenCalledWith('ESENCIAL')
    expect(auth.updateUser).toHaveBeenCalledWith({ onboardingState: 'PENDIENTE_EMPRESA', onboardingPlanCode: 'ESENCIAL' })
  })

  it('preselecciona el plan elegido desde la página pública', () => {
    sessionStorage.setItem('safe:company-onboarding-plan-intent', 'CRECIMIENTO')
    render(
      <MemoryRouter initialEntries={['/app/onboarding/plan']}>
        <Routes><Route path="/app/onboarding/plan" element={<OnboardingPlanScreen />} /></Routes>
      </MemoryRouter>,
    )

    expect(screen.getByRole('button', { name: /Plan Crecimiento/i })).toHaveAttribute('aria-pressed', 'true')
  })

  it('mantiene el foco en el diálogo, deja salir con Escape y devuelve el foco al activador', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/app/onboarding/plan']}>
        <Routes><Route path="/app/onboarding/plan" element={<OnboardingPlanScreen />} /></Routes>
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /Plan Esencial/i }))
    const trigger = screen.getByRole('button', { name: 'Continuar con Esencial' })
    await user.click(trigger)
    const titulo = await screen.findByRole('heading', { name: 'Confirmar plan Esencial' })
    await waitFor(() => expect(titulo).toHaveFocus())

    await user.tab()
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Simular compra' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(simulateCompanyCheckout).not.toHaveBeenCalled()
  })
})
