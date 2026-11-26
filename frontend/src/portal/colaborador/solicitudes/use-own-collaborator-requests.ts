import { useCallback, useEffect, useState } from 'react'
import { getMyCollaboratorRequest, getMyCollaboratorRequests } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { esSinPerfil } from '@/portal/colaborador/sin-perfil'
import { mapCollaboratorRequest, type CollaboratorRequest } from './request-mapping'

export function useOwnCollaboratorRequests() {
  const { user } = useAuth()
  const userId = user?.role === 'COLABORADOR' ? user.userId : null
  const [version, setVersion] = useState(0)
  const key = userId ? `${userId}:${version}` : null
  const [loaded, setLoaded] = useState<{
    key: string
    requests: CollaboratorRequest[] | null
    error: string | null
    sinPerfil?: boolean
  } | null>(null)

  useEffect(() => {
    if (!key) return
    let current = true
    const load = async () => {
      const first = await getMyCollaboratorRequests(1)
      const items = [...first.items]
      for (let page = 2; page <= first.total_pages; page += 1) {
        if (!current) return []
        items.push(...(await getMyCollaboratorRequests(page)).items)
      }
      return items.map(mapCollaboratorRequest)
    }
    load()
      .then((requests) => { if (current) setLoaded({ key, requests, error: null }) })
      .catch((cause: unknown) => {
        if (current) {
          setLoaded({
            key,
            requests: null,
            error: cause instanceof Error ? cause.message : 'No se pudieron cargar tus solicitudes.',
            sinPerfil: esSinPerfil(cause),
          })
        }
      })
    return () => { current = false }
  }, [key])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  const current = key !== null && loaded?.key === key ? loaded : null
  return {
    requests: current?.requests ?? [],
    isLoading: user === null || (key !== null && current === null),
    error: current?.error ?? null,
    sinPerfil: current?.sinPerfil ?? false,
    reload,
  }
}

export function useOwnCollaboratorRequest(requestId: string, refreshVersion = 0) {
  const { user } = useAuth()
  const userId = user?.role === 'COLABORADOR' ? user.userId : null
  const [version, setVersion] = useState(0)
  const key = userId && requestId ? `${userId}:${requestId}:${version}:${refreshVersion}` : null
  const [loaded, setLoaded] = useState<{
    key: string
    request: CollaboratorRequest | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!key) return
    let current = true
    getMyCollaboratorRequest(requestId)
      .then((dto) => {
        if (current) setLoaded({ key, request: mapCollaboratorRequest(dto), error: null })
      })
      .catch((cause: unknown) => {
        if (current) {
          setLoaded({
            key,
            request: null,
            error: cause instanceof Error ? cause.message : 'No se pudo cargar el detalle de la solicitud.',
          })
        }
      })
    return () => { current = false }
  }, [key, requestId])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  const current = key !== null && loaded?.key === key ? loaded : null
  return {
    request: current?.request ?? null,
    isLoading: user === null || (key !== null && current === null),
    error: current?.error ?? null,
    reload,
  }
}
