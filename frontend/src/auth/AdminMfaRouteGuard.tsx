import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ADMIN_MFA_SETUP_PATH, shouldRedirectAdminToMfaSetup } from './admin-mfa-route'
import { useAuth } from './AuthContext'

export function AdminMfaRouteGuard({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const location = useLocation()

  if (shouldRedirectAdminToMfaSetup(user?.role, user?.mfaHabilitado, location.pathname)) {
    return <Navigate to={ADMIN_MFA_SETUP_PATH} replace />
  }
  if (user?.role === 'ADMIN' && user.mfaHabilitado && !user.permissions?.includes('ADMIN_ACCESS')) {
    return (
      <main role="alert" className="mx-auto max-w-2xl p-6">
        <h1 className="text-xl font-semibold">Acceso administrativo no disponible</h1>
        <p className="mt-2">No tienes permiso para acceder a administración.</p>
        <button
          type="button"
          className="mt-4 min-h-10 rounded-md border border-line px-4 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => { void logout() }}
        >
          Cerrar sesión
        </button>
      </main>
    )
  }
  return <>{children}</>
}
