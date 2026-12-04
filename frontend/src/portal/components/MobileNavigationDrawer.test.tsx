import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { AuthUser } from '@/auth/AuthContext'

const auth = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))

import { MobileNavigationDrawer } from './MobileNavigationDrawer'
import { OnboardingGate } from '@/portal/onboarding/OnboardingGate'
import { OnboardingWalkthrough } from '@/portal/onboarding/OnboardingWalkthrough'

function Location() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname}{location.search}</p>
}

function PortalOnboarding() {
  return (
    <>
      <OnboardingGate>
        <Routes>
          <Route path="/app/dashboard" element={<p>Dashboard de muestra</p>} />
          <Route path="/app/onboarding/plan" element={<p>Selección del plan</p>} />
        </Routes>
      </OnboardingGate>
      <MobileNavigationDrawer open onClose={() => undefined} />
      <OnboardingWalkthrough />
    </>
  )
}

describe('MobileNavigationDrawer en onboarding', () => {
  beforeEach(() => {
    sessionStorage.clear()
    auth.user = {
      userId: 'empresa-1', role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec',
      telefono: '', pais: '', ciudad: '', iniciales: 'AP', mfaHabilitado: false, onboardingState: 'PENDIENTE_PLAN',
    }
  })

  it('ofrece repetir el Tour desde el menú móvil y cierra el menú al elegirlo', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <MemoryRouter initialEntries={['/app/onboarding/plan']}>
        <Location />
        <MobileNavigationDrawer open onClose={onClose} />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('link', { name: 'Modo Tour' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/app/dashboard?tour=1&walkthrough=1&step=0')
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('mantiene el enlace Modo Tour al salir de una repetición abierta por URL', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/app/dashboard?tour=1&walkthrough=1&step=0']}>
        <Location />
        <PortalOnboarding />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: 'Salir del modo Tour' }))

    expect(JSON.parse(sessionStorage.getItem('safe.portal.tour-exploracion') ?? '{}').explorando).toBe(false)
    expect(await screen.findByRole('link', { name: 'Modo Tour' })).toHaveAttribute(
      'href',
      '/app/dashboard?tour=1&walkthrough=1&step=0',
    )
  })
})
