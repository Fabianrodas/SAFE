import type { ReactNode } from 'react'
import './admin.css'
import { AdminSecurityAlertsProvider } from './security/AdminSecurityAlertsContext'

export function AdminDataBoundary({ children }: { children: ReactNode }) {
  return <AdminSecurityAlertsProvider><div className="admin-surface">{children}</div></AdminSecurityAlertsProvider>
}
