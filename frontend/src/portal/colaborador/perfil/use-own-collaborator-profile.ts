import { useCallback, useEffect, useState } from 'react'
import {
  getMyCollaboratorProfile,
  updateMyCollaboratorProfile,
  type CollaboratorProfileDto,
  type CollaboratorProfilePatch,
} from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { esSinPerfil } from '@/portal/colaborador/sin-perfil'

export function useOwnCollaboratorProfile() {
  const { user, updateUser } = useAuth()
  const authenticatedUserId = user?.role === 'COLABORADOR' ? user.userId : null
  const [reloadVersion, setReloadVersion] = useState(0)
  const requestKey = authenticatedUserId ? `${authenticatedUserId}:${reloadVersion}` : null
  const [loaded, setLoaded] = useState<{
    key: string
    profile: CollaboratorProfileDto | null
    error: string | null
    sinPerfil?: boolean
  } | null>(null)

  useEffect(() => {
    if (!authenticatedUserId || !requestKey) return

    let current = true
    getMyCollaboratorProfile()
      .then((loaded) => {
        if (current) setLoaded({ key: requestKey, profile: loaded, error: null })
      })
      .catch((cause: unknown) => {
        if (current) {
          const error = cause instanceof Error
            ? cause.message
            : 'No se pudo cargar tu perfil. Intenta nuevamente.'
          setLoaded({ key: requestKey, profile: null, error, sinPerfil: esSinPerfil(cause) })
        }
      })
    return () => {
      current = false
    }
  }, [authenticatedUserId, requestKey])

  const reload = useCallback(() => setReloadVersion((version) => version + 1), [])

  const save = useCallback(
    async (patch: CollaboratorProfilePatch) => {
      const updated = await updateMyCollaboratorProfile(patch)
      setLoaded({ key: requestKey ?? '', profile: updated, error: null })
      updateUser({
        nombres: updated.nombres,
        apellidos: updated.apellidos,
        correo: updated.correo,
        telefono: updated.telefono ?? '',
        pais: updated.pais ?? '',
        ciudad: updated.ciudad ?? '',
      })
      return updated
    },
    [requestKey, updateUser],
  )

  const matchingLoad = requestKey !== null && loaded?.key === requestKey ? loaded : null
  return {
    profile: matchingLoad?.profile ?? null,
    isLoading: user === null || (requestKey !== null && matchingLoad === null),
    error: matchingLoad?.error ?? null,
    sinPerfil: matchingLoad?.sinPerfil ?? false,
    reload,
    save,
  }
}
