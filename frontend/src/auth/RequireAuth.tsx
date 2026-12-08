import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading, serviceUnavailable, retrySession, signOutRedirect } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <div role="status" className="sr-only">Cargando sesión…</div>
  }

  if (!user && serviceUnavailable) {
    return (
      <div role="alert" className="mx-auto mt-24 max-w-md p-6 text-center">
        <p className="font-semibold text-navy-900">No pudimos contactar a SAFE.</p>
        <p className="mt-2 text-sm text-navy-600">Tu sesión puede seguir activa. Revisa tu conexión e inténtalo de nuevo.</p>
        <button type="button" className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-semibold" onClick={retrySession}>
          Reintentar
        </button>
      </div>
    )
  }

  if (!user) {
    if (signOutRedirect) return <Navigate to={signOutRedirect} replace />
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}
