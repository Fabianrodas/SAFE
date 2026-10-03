import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiRequestError, getAdminSecurityAlerts, type AdminSecurityAlert } from '@/api/public'

type AdminSecurityAlertsValue = {
  alerts: AdminSecurityAlert[]
  isLoading: boolean
  error: string | null
  reload: () => Promise<void>
}

const AdminSecurityAlertsContext = createContext<AdminSecurityAlertsValue | null>(null)

function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message
  return 'No se pudieron cargar las alertas de seguridad.'
}

export function AdminSecurityAlertsProvider({ children }: { children: ReactNode }) {
  const [alerts, setAlerts] = useState<AdminSecurityAlert[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await getAdminSecurityAlerts()
      setAlerts(response.items)
    } catch (cause) {
      setAlerts([])
      setError(loadErrorMessage(cause))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const value = useMemo(() => ({ alerts, isLoading, error, reload }), [alerts, error, isLoading, reload])
  return <AdminSecurityAlertsContext.Provider value={value}>{children}</AdminSecurityAlertsContext.Provider>
}

export function useAdminSecurityAlerts(): AdminSecurityAlertsValue {
  const context = useContext(AdminSecurityAlertsContext)
  if (!context) throw new Error('useAdminSecurityAlerts must be used within AdminSecurityAlertsProvider')
  return context
}
