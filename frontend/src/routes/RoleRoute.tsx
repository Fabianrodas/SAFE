import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth, type AppRole } from '@/auth/AuthContext'

export function RoleRoute({ allow, children }: { allow: AppRole[]; children: ReactNode }) {
  const { user } = useAuth()
  if (!user || !allow.includes(user.role)) return <Navigate to="/app/dashboard" replace />
  return <>{children}</>
}
