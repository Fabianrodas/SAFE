import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiRequestError, getAdminSecurityAlerts, type AdminSecurityAlert } from '@/api/public'

type AdminSecurityAlertsValue = {
  alerts: AdminSecurityAlert[]
  isLoading: boolean
  error: string | null
  lastUpdatedAt: string | null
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
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null)
  const requestVersion = useRef(0)

  const reload = useCallback(async () => {
    const currentVersion = ++requestVersion.current
    setIsLoading(true)
    setError(null)
    try {
      const response = await getAdminSecurityAlerts()
      if (currentVersion !== requestVersion.current) return
      setAlerts(response.items)
      setLastUpdatedAt(new Date().toISOString())
    } catch (cause) {
      if (currentVersion !== requestVersion.current) return
      setError(loadErrorMessage(cause))
    } finally {
      if (currentVersion === requestVersion.current) setIsLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (!document.hidden) void reload()
    }
    const timer = window.setInterval(refreshWhenVisible, 30_000)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [reload])

  const value = useMemo(
    () => ({ alerts, isLoading, error, lastUpdatedAt, reload }),
    [alerts, error, isLoading, lastUpdatedAt, reload],
  )
  return <AdminSecurityAlertsContext.Provider value={value}>{children}</AdminSecurityAlertsContext.Provider>
}

export function useAdminSecurityAlerts(): AdminSecurityAlertsValue {
  const context = useContext(AdminSecurityAlertsContext)
  if (!context) throw new Error('useAdminSecurityAlerts must be used within AdminSecurityAlertsProvider')
  return context
}
