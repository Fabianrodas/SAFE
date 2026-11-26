import { useCallback, useEffect, useState } from 'react'
import {
  getCollaboratorNotificationPreferences,
  updateCollaboratorNotificationPreference,
  type CollaboratorNotificationCategory,
  type CollaboratorNotificationPreference,
} from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { esSinPerfil } from '@/portal/colaborador/sin-perfil'

type LoadedPreferences = {
  key: string
  preferences: CollaboratorNotificationPreference[]
  error: string | null
  sinPerfil?: boolean
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'No se pudieron cargar tus preferencias de notificación.'
}

export function useOwnCollaboratorNotificationPreferences() {
  const { user } = useAuth()
  const userId = user?.role === 'COLABORADOR' ? user.userId : null
  const [version, setVersion] = useState(0)
  const key = userId ? `${userId}:${version}` : null
  const [loaded, setLoaded] = useState<LoadedPreferences | null>(null)
  const [savingCategory, setSavingCategory] = useState<CollaboratorNotificationCategory | null>(null)

  useEffect(() => {
    if (!key) return
    let active = true
    getCollaboratorNotificationPreferences()
      .then((response) => {
        if (active) setLoaded({ key, preferences: response.items, error: null })
      })
      .catch((cause: unknown) => {
        if (active) setLoaded({ key, preferences: [], error: errorMessage(cause), sinPerfil: esSinPerfil(cause) })
      })
    return () => { active = false }
  }, [key])

  const reload = useCallback(() => setVersion((current) => current + 1), [])

  const update = useCallback(async (
    category: CollaboratorNotificationCategory,
    patch: Partial<Pick<CollaboratorNotificationPreference, 'correo_activo' | 'frecuencia'>>,
  ) => {
    if (!key || savingCategory) return
    setSavingCategory(category)
    setLoaded((current) => current?.key === key ? { ...current, error: null } : current)
    try {
      const saved = await updateCollaboratorNotificationPreference(category, patch)
      setLoaded((current) => current?.key === key
        ? {
            ...current,
            preferences: current.preferences.map((preference) =>
              preference.categoria === category ? saved : preference,
            ),
          }
        : current)
    } catch (cause) {
      setLoaded((current) => current?.key === key
        ? { ...current, error: errorMessage(cause) }
        : current)
    } finally {
      setSavingCategory(null)
    }
  }, [key, savingCategory])

  const current = key !== null && loaded?.key === key ? loaded : null
  return {
    preferences: current?.preferences ?? [],
    isLoading: user === null || (key !== null && current === null),
    savingCategory,
    error: current?.error ?? null,
    sinPerfil: current?.sinPerfil ?? false,
    reload,
    update,
  }
}
