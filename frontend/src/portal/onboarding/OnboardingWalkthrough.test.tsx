import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { AuthUser } from '@/auth/AuthContext'
import { completeCompanyTour } from '@/api/public'

const auth = vi.hoisted(() => ({ user: null as AuthUser | null, updateUser: vi.fn() }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  completeCompanyTour: vi.fn(),
}))

import { OnboardingWalkthrough } from './OnboardingWalkthrough'

function Location() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname}{location.search}</p>
}

function RepetirRecorrido() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate('/app/dashboard?tour=1&walkthrough=1&step=0')}>Repetir recorrido</button>
}

function montar(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Location />
      <Routes><Route path="/app/*" element={<p>SAFE</p>} /></Routes>
      <RepetirRecorrido />
      <OnboardingWalkthrough />
    </MemoryRouter>,
  )
}

function user(state: AuthUser['onboardingState']): AuthUser {
  return { role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec', telefono: '', pais: '', ciudad: '', iniciales: 'AP', mfaHabilitado: false, onboardingState: state }
}

describe('OnboardingWalkthrough', () => {
  beforeEach(() => {
    sessionStorage.clear()
    auth.updateUser.mockReset()
    vi.mocked(completeCompanyTour).mockReset().mockResolvedValue({ estado: 'PENDIENTE_PLAN', plan_codigo: null, pago_simulado: false, tour_completado_en: null, empresa_id: null })
  })

  it('guarda el tour inicial y lleva a escoger el plan al completar el último paso', async () => {
    auth.user = user('PENDIENTE_TOUR')
    montar('/app/marketplace?walkthrough=first&step=6')
    fireEvent.click(screen.getByRole('button', { name: 'Elegir un plan' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/onboarding/plan'))
    expect(completeCompanyTour).toHaveBeenCalledOnce()
    expect(auth.updateUser).toHaveBeenCalledWith({ onboardingState: 'PENDIENTE_PLAN' })
  })

  it('minimiza la tarjeta sin salir del módulo y la reabre con un clic', async () => {
    auth.user = user('PENDIENTE_PLAN')
    montar('/app/indicadores?tour=1&walkthrough=1&step=3')
    expect(screen.getByRole('heading', { name: 'Indicadores financieros' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver la pantalla' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/app/indicadores?tour=1&walkthrough=1&step=3')
    expect(screen.queryByRole('heading', { name: 'Indicadores financieros' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Recorrido · Indicadores financieros/ }))
    expect(screen.getByRole('heading', { name: 'Indicadores financieros' })).toBeInTheDocument()
    expect(completeCompanyTour).not.toHaveBeenCalled()
  })

  it('salta directo a cualquier módulo desde la barra del recorrido', async () => {
    auth.user = user('PENDIENTE_PLAN')
    montar('/app/dashboard?tour=1&walkthrough=1')
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Prueba escenarios' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/simulador'))
    expect(screen.getByRole('heading', { name: 'Prueba escenarios' })).toBeInTheDocument()
  })

  it('permite avanzar al repetir el tour después de finalizar el primero', async () => {
    auth.user = user('PENDIENTE_TOUR')
    auth.updateUser.mockImplementation((patch: Partial<AuthUser>) => {
      if (auth.user) auth.user = { ...auth.user, ...patch }
    })
    montar('/app/marketplace?walkthrough=first&step=6')

    fireEvent.click(screen.getByRole('button', { name: 'Elegir un plan' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/onboarding/plan'))
    fireEvent.click(screen.getByRole('button', { name: 'Repetir recorrido' }))

    const siguiente = await screen.findByRole('button', { name: 'Siguiente' })
    expect(siguiente).toBeEnabled()
    fireEvent.click(siguiente)
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/empresa'))
    expect(screen.getByRole('heading', { name: 'La información de tu empresa' })).toBeInTheDocument()
  })

  it('recorre los siete módulos y ofrece salir al repetirlo después del primer ingreso', async () => {
    auth.user = user('PENDIENTE_TOUR')
    auth.updateUser.mockImplementation((patch: Partial<AuthUser>) => {
      if (auth.user) auth.user = { ...auth.user, ...patch }
    })
    montar('/app/dashboard?walkthrough=first&step=0')

    const titulos = [
      'Tu resumen financiero',
      'La información de tu empresa',
      'Estados financieros',
      'Indicadores financieros',
      'Obligaciones y fechas',
      'Prueba escenarios',
      'Encuentra profesionales',
    ]
    for (const [index, titulo] of titulos.entries()) {
      expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument()
      if (index < titulos.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
      }
    }

    fireEvent.click(screen.getByRole('button', { name: 'Elegir un plan' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/onboarding/plan'))
    fireEvent.click(screen.getByRole('button', { name: 'Repetir recorrido' }))
    expect(await screen.findByRole('button', { name: 'Salir del modo Tour' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salir del modo Tour' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/onboarding/plan'))
  })
})
