import { useEffect, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { esPasoTourInicial, onboardingDestino, puedeExplorarTour } from './pasos-tour'
import { useExploracionTour } from './exploracion'

export function OnboardingGate({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { pathname, search } = useLocation()
  const exploracion = useExploracionTour()
  const query = new URLSearchParams(search)
  const entraPorUrl = query.get('tour') === '1' || query.get('walkthrough') !== null
  const state = user?.role === 'EMPRESA' ? user.onboardingState ?? 'COMPLETADO' : 'COMPLETADO'
  const enTour = state === 'PENDIENTE_TOUR' || state === 'PENDIENTE_PLAN'
  // Entrar con un enlace del Tour lo deja activo para toda la sesión: navegar ya no lo pierde.
  useEffect(() => {
    if (enTour && entraPorUrl && !exploracion.explorando) exploracion.activar()
  }, [enTour, entraPorUrl, exploracion])
  if (user?.role !== 'EMPRESA') return <>{children}</>
  const explorando = entraPorUrl || exploracion.explorando
  if (pathname === '/app/onboarding/plan' && state !== 'PENDIENTE_PLAN') {
    return <Navigate to={onboardingDestino(state)} replace />
  }
  if (state === 'PENDIENTE_TOUR') {
    if ((query.get('walkthrough') === 'first' || explorando) && esPasoTourInicial(pathname)) return <>{children}</>
    return <Navigate to={onboardingDestino(state)} replace />
  }
  if (state === 'PENDIENTE_PLAN') {
    if (pathname === '/app/onboarding/plan') return <>{children}</>
    if (explorando && puedeExplorarTour(pathname)) return <>{children}</>
    return <Navigate to={onboardingDestino(state)} replace />
  }
  if (state === 'PENDIENTE_EMPRESA' && pathname !== '/app/empresa/registrar') {
    return <Navigate to={onboardingDestino(state)} replace />
  }
  return <>{children}</>
}
