import type { ReactNode } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { AdminMfaRouteGuard } from '@/auth/AdminMfaRouteGuard'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { AdminDataBoundary } from '@/portal/admin/AdminDataBoundary'
import { assertNever } from '@/portal/navigation'
import {
  AdminDashboardScreen,
  AdminEditAccountScreen,
  AdminSettingsScreen,
  AdminTutorialsScreen,
  CollaboratorDashboardScreen,
  CollaboratorSettingsScreen,
  CollaboratorTutorialsScreen,
  ConfiguracionScreen,
  DashboardScreen,
  EditarCuentaScreen,
  TutorialesScreen,
} from './screens'

export function DashboardResolver() {
  const { user } = useAuth()
  const role = user?.role
  switch (role) {
    case 'EMPRESA': return <DashboardScreen />
    case 'COLABORADOR': return <CollaboratorDashboardScreen />
    case 'ADMIN': return <AdminDashboardScreen />
    case undefined: return null
    default: return assertNever(role)
  }
}

export function TutorialesResolver() {
  const { user } = useAuth()
  const role = user?.role
  switch (role) {
    case 'EMPRESA': return <TutorialesScreen />
    case 'COLABORADOR': return <CollaboratorTutorialsScreen />
    case 'ADMIN': return <AdminTutorialsScreen />
    case undefined: return null
    default: return assertNever(role)
  }
}

export function ConfiguracionResolver() {
  const { user } = useAuth()
  const role = user?.role
  switch (role) {
    case 'EMPRESA': return <ConfiguracionScreen />
    case 'COLABORADOR': return <CollaboratorSettingsScreen />
    case 'ADMIN': return <AdminSettingsScreen />
    case undefined: return null
    default: return assertNever(role)
  }
}

export function EditarCuentaResolver() {
  const { user } = useAuth()
  return user?.role === 'ADMIN' ? <AdminEditAccountScreen /> : <EditarCuentaScreen />
}

export function PortalProviderByRole({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const role = user?.role
  switch (role) {
    case 'EMPRESA':
    case 'COLABORADOR':
      return <PortalDataProvider>{children}</PortalDataProvider>
    case 'ADMIN':
      return (
        <PortalDataProvider>
          <AdminMfaRouteGuard>
            <AdminDataBoundary>{children}</AdminDataBoundary>
          </AdminMfaRouteGuard>
        </PortalDataProvider>
      )
    case undefined:
      return null
    default:
      return assertNever(role)
  }
}
