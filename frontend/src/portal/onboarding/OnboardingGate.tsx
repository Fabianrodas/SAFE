import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { esPasoTourInicial, onboardingDestino, puedeExplorarTour } from './pasos-tour'

export function OnboardingGate({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { pathname, search } = useLocation()
  if (user?.role !== 'EMPRESA') return <>{children}</>

  const state = user.onboardingState ?? 'COMPLETADO'
  const query = new URLSearchParams(search)
  if (pathname === '/app/onboarding/plan' && state !== 'PENDIENTE_PLAN') {
    return <Navigate to={onboardingDestino(state)} replace />
  }
  if (state === 'PENDIENTE_TOUR') {
    if (query.get('walkthrough') === 'first' && esPasoTourInicial(pathname)) return <>{children}</>
    return <Navigate to={onboardingDestino(state)} replace />
  }
  if (state === 'PENDIENTE_PLAN') {
    if (pathname === '/app/onboarding/plan') return <>{children}</>
    if (query.get('tour') === '1' && puedeExplorarTour(pathname)) return <>{children}</>
    return <Navigate to={onboardingDestino(state)} replace />
  }
  if (state === 'PENDIENTE_EMPRESA' && pathname !== '/app/empresa/registrar') {
    return <Navigate to={onboardingDestino(state)} replace />
  }
  return <>{children}</>
}
