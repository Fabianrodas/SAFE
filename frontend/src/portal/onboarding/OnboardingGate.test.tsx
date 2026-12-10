import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { AuthUser } from '@/auth/AuthContext'

const auth = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))

import { OnboardingGate } from './OnboardingGate'
import { navItemsParaUsuario } from '@/portal/navigation'

const usuario = (onboardingState: AuthUser['onboardingState']): AuthUser => ({
  role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec', telefono: '', pais: '', ciudad: '',
  iniciales: 'AP', mfaHabilitado: false, onboardingState,
})

function montar(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Ubicacion />
      <Routes>
        <Route path="/app/*" element={<OnboardingGate><p>Pantalla permitida</p></OnboardingGate>} />
      </Routes>
    </MemoryRouter>,
  )
}

function Ubicacion() {
  const location = useLocation()
  return <p data-testid="ubicacion">{location.pathname}{location.search}</p>
}

describe('flujo de incorporación de Empresa', () => {
  beforeEach(() => { auth.user = usuario('PENDIENTE_PLAN'); sessionStorage.clear() })

  it('manda de vuelta al plan al abandonar antes de escogerlo', async () => {
    montar('/app/dashboard')
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/onboarding/plan'))
    expect(navItemsParaUsuario(auth.user!, '')).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Escoge tu plan ideal', path: '/app/onboarding/plan' }),
      expect.objectContaining({ label: 'Modo Tour', path: '/app/dashboard?tour=1&walkthrough=1&step=0' }),
    ]))
  })

  it('permite volver al Tour y muestra sus secciones mientras la compra sigue pendiente', () => {
    montar('/app/configuracion?tour=1&browse=1')
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/configuracion?tour=1&browse=1')
    expect(navItemsParaUsuario(auth.user!, '?tour=1')).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Financiero', path: '/app/financiero?tour=1&browse=1' }),
      expect.objectContaining({ label: 'Plan', path: '/app/onboarding/plan' }),
    ]))
  })

  it('recuerda el Tour en la sesión: navegar sin ?tour=1 ya no saca al plan', async () => {
    const primera = montar('/app/dashboard?tour=1&browse=1')
    await waitFor(() => expect(sessionStorage.getItem('safe.portal.tour-exploracion')).toContain('"explorando":true'))
    primera.unmount()
    montar('/app/indicadores')
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/indicadores')
    expect(screen.getByText('Pantalla permitida')).toBeInTheDocument()
    expect(navItemsParaUsuario(auth.user!, '', true)).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Indicadores' }),
    ]))
  })

  it('durante el recorrido inicial el menú solo ofrece módulos que el Tour deja abrir', async () => {
    auth.user = usuario('PENDIENTE_TOUR')
    const inicio = montar('/app/dashboard?walkthrough=first&step=0')
    await waitFor(() => expect(sessionStorage.getItem('safe.portal.tour-exploracion')).toContain('"explorando":true'))
    inicio.unmount()
    const items = navItemsParaUsuario(auth.user, '')
    expect(items.map((item) => item.label)).not.toContain('Plan')
    for (const item of items) {
      const vista = montar(item.path)
      expect(screen.getByTestId('ubicacion')).toHaveTextContent(item.path)
      vista.unmount()
    }
  })

  it('limita el menú al registro cuando el plan ya está elegido', () => {
    auth.user = usuario('PENDIENTE_EMPRESA')
    expect(navItemsParaUsuario(auth.user, '')).toEqual([
      expect.objectContaining({ label: 'Registra tu empresa', path: '/app/empresa/registrar' }),
    ])
  })

  it.each([
    ['PENDIENTE_TOUR', '/app/onboarding/plan', '/app/dashboard?walkthrough=first&step=0'],
    ['PENDIENTE_PLAN', '/app/empresa/registrar', '/app/onboarding/plan'],
    ['PENDIENTE_EMPRESA', '/app/dashboard', '/app/empresa/registrar'],
  ] as const)('recupera el estado %s al abrir un enlace fuera de secuencia', async (state, path, destination) => {
    auth.user = usuario(state)
    montar(path)
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent(destination))
  })
})
