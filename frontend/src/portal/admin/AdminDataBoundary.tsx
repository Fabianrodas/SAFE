import type { ReactNode } from 'react'
import './admin.css'
import { AdminDataProvider } from './data/AdminDataContext'
import { AdminSecurityAlertsProvider } from './security/AdminSecurityAlertsContext'

export function AdminDataBoundary({ children }: { children: ReactNode }) {
  return <AdminSecurityAlertsProvider><AdminDataProvider><div className="admin-surface">{children}</div></AdminDataProvider></AdminSecurityAlertsProvider>
}
