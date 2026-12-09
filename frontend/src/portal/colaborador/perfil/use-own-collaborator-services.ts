import { useCallback, useEffect, useState } from 'react'
import { getMyCollaboratorServices, type CollaboratorServicesPage } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { loadPagesInBatches } from './load-pages'

export function useOwnCollaboratorServices(activeOnly = false, page = 1, allPages = false) {
  const { user } = useAuth()
  const userId = user?.role === 'COLABORADOR' ? user.userId : null
  const [version, setVersion] = useState(0)
  const key = userId ? `${userId}:${page}:${activeOnly}:${allPages}:${version}` : null
  const [loaded, setLoaded] = useState<{
    key: string; data: CollaboratorServicesPage | null; error: string | null
  } | null>(null)

  useEffect(() => {
    if (!key) return
    let current = true
    const load = async () => {
      const first = await getMyCollaboratorServices(page, activeOnly)
      const items = [...first.items]
      if (allPages) {
        const lastPage = Math.ceil(first.total / first.page_size)
        const remainingPages = Array.from(
          { length: Math.max(0, lastPage - page) },
          (_, index) => page + index + 1,
        )
        const remaining = await loadPagesInBatches(
          remainingPages,
          (next) => getMyCollaboratorServices(next, activeOnly),
          () => current,
        )
        if (!current) return first
        items.push(...remaining.flatMap((result) => result.items))
      }
      return { ...first, items }
    }
    load()
      .then((data) => { if (current) setLoaded({ key, data, error: null }) })
      .catch((cause: unknown) => {
        if (current) setLoaded({ key, data: null, error: cause instanceof Error ? cause.message : 'No se pudieron cargar tus servicios.' })
      })
    return () => { current = false }
  }, [key, page, activeOnly, allPages])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  const current = key !== null && loaded?.key === key ? loaded : null
  return {
    services: current?.data?.items ?? [], total: current?.data?.total ?? 0,
    isLoading: user === null || (key !== null && current === null),
    error: current?.error ?? null, reload,
  }
}
