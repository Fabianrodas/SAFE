import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCollaboratorNotificationPreferences,
  updateCollaboratorNotificationPreference,
  type CollaboratorNotificationPreference,
} from '@/api/public'
import { useOwnCollaboratorNotificationPreferences } from './use-own-collaborator-notification-preferences'

const auth = vi.hoisted(() => ({ user: { userId: 'owner-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({
  getCollaboratorNotificationPreferences: vi.fn(),
  updateCollaboratorNotificationPreference: vi.fn(),
}))

const preferences: CollaboratorNotificationPreference[] = [
  { categoria: 'NEW_REQUEST', correo_activo: true, frecuencia: 'INMEDIATA' },
  { categoria: 'NEW_REVIEW', correo_activo: true, frecuencia: 'SEMANAL' },
]

describe('owned collaborator notification preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'owner-a', role: 'COLABORADOR' }
  })

  it('loads server preferences and only replaces a row after its update succeeds', async () => {
    vi.mocked(getCollaboratorNotificationPreferences).mockResolvedValue({ items: preferences })
    vi.mocked(updateCollaboratorNotificationPreference).mockResolvedValue({
      categoria: 'NEW_REQUEST', correo_activo: false, frecuencia: 'INMEDIATA',
    })
    const { result } = renderHook(() => useOwnCollaboratorNotificationPreferences())
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.preferences).toEqual(preferences)

    await act(async () => {
      await result.current.update('NEW_REQUEST', { correo_activo: false })
    })
    expect(updateCollaboratorNotificationPreference).toHaveBeenCalledWith(
      'NEW_REQUEST', { correo_activo: false },
    )
    expect(result.current.preferences[0]?.correo_activo).toBe(false)
    expect(result.current.preferences[1]).toEqual(preferences[1])
  })

  it('does not invent defaults after a failed load and retries with fresh server state', async () => {
    vi.mocked(getCollaboratorNotificationPreferences)
      .mockRejectedValueOnce(new Error('Servicio no disponible.'))
      .mockResolvedValueOnce({ items: preferences })
    const { result } = renderHook(() => useOwnCollaboratorNotificationPreferences())
    await waitFor(() => expect(result.current.error).toBe('Servicio no disponible.'))
    expect(result.current.preferences).toEqual([])
    await act(async () => result.current.reload())
    await waitFor(() => expect(result.current.error).toBeNull())
    expect(result.current.preferences).toEqual(preferences)
    expect(getCollaboratorNotificationPreferences).toHaveBeenCalledTimes(2)
  })

  it('does not load collaborator preferences for a different role', () => {
    auth.user = { userId: 'company-a', role: 'EMPRESA' }
    const { result } = renderHook(() => useOwnCollaboratorNotificationPreferences())
    expect(getCollaboratorNotificationPreferences).not.toHaveBeenCalled()
    expect(result.current.preferences).toEqual([])
    expect(result.current.isLoading).toBe(false)
  })
})
