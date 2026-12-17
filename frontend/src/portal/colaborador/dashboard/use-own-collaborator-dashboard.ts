import { useCallback, useEffect, useState } from 'react'
import { getMyCollaboratorDashboard, type CollaboratorDashboard } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { esSinPerfil } from '@/portal/colaborador/sin-perfil'

export function useOwnCollaboratorDashboard(vista: CollaboratorDashboard['vista'] = 'MES') {
  const { user } = useAuth()
  const userId = user?.role === 'COLABORADOR' ? user.userId : null
  const [version, setVersion] = useState(0)
  const key = userId ? `${userId}:${vista}:${version}` : null
  const [loaded, setLoaded] = useState<{
    key: string
    dashboard: CollaboratorDashboard | null
    error: string | null
    sinPerfil?: boolean
  } | null>(null)

  useEffect(() => {
    if (!key) return
    let current = true
    getMyCollaboratorDashboard(vista)
      .then((dashboard) => {
        if (current) setLoaded({ key, dashboard, error: null })
      })
      .catch((cause: unknown) => {
        if (current) {
          setLoaded({
            key,
            dashboard: null,
            error: cause instanceof Error ? cause.message : 'No se pudo cargar el dashboard.',
            sinPerfil: esSinPerfil(cause),
          })
        }
      })
    return () => { current = false }
  }, [key, vista])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  const matchingLoad = key !== null && loaded?.key === key ? loaded : null
  return {
    dashboard: matchingLoad?.dashboard ?? null,
    isLoading: user === null || (key !== null && matchingLoad === null),
    error: matchingLoad?.error ?? null,
    sinPerfil: matchingLoad?.sinPerfil ?? false,
    reload,
  }
}
