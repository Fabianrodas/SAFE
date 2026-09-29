import { useEffect } from 'react'
import { AlertsNotificationsScreen } from './AlertsNotificationsScreen'
import { useAlertItems } from './useTopbarItems'
import { usePortalData } from '@/portal/PortalDataContext'

export function AlertasScreen() {
  const items = useAlertItems()
  const { empresaActiva, serverOwnedCompanyIds, companyContextLoading, refreshCompanyObligations } = usePortalData()
  useEffect(() => {
    if (serverOwnedCompanyIds.has(empresaActiva.id) && !companyContextLoading) {
      void refreshCompanyObligations(empresaActiva.id)
    }
  }, [empresaActiva.id, serverOwnedCompanyIds, companyContextLoading, refreshCompanyObligations])
  return (
    <AlertsNotificationsScreen
      titulo="Alertas prioritarias"
      descripcion="Obligaciones y vencimientos que requieren tu atención."
      items={items}
      emptyMessage="No tienes alertas pendientes."
    />
  )
}
