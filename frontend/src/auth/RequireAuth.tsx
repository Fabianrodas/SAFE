import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading, signOutRedirect } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <div role="status" className="sr-only">Cargando sesión…</div>
  }

  if (!user) {
    if (signOutRedirect) return <Navigate to={signOutRedirect} replace />
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}
