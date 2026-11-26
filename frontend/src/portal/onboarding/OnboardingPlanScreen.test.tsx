import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
})
