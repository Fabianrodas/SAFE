import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMyCollaboratorDashboard, type CollaboratorDashboard } from '@/api/public'
import { useOwnCollaboratorDashboard } from './use-own-collaborator-dashboard'

const auth = vi.hoisted(() => ({
  user: { userId: 'owner-a', role: 'COLABORADOR' } as { userId: string; role: string } | null,
}))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({ getMyCollaboratorDashboard: vi.fn() }))

const emptyDashboard: CollaboratorDashboard = {
  vista: 'MES',
  desde: '2026-10-01',
  hasta: '2026-10-15',
  anterior_desde: '2025-10-01',
  anterior_hasta: '2025-10-15',
  comparable: true,
  solicitudes_pendientes: 0,
  citas_este_mes: 0,
  servicios_completados: 0,
  calificacion_promedio: null,
  cantidad_resenas: 0,
  metricas: [],
  solicitud_reciente: null,
}

describe('owned collaborator dashboard loading', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'owner-a', role: 'COLABORADOR' }
  })

  it('loads the server aggregate and retries a recoverable error', async () => {
    vi.mocked(getMyCollaboratorDashboard)
      .mockRejectedValueOnce(new Error('Dashboard temporalmente no disponible.'))
      .mockResolvedValueOnce(emptyDashboard)
    const { result } = renderHook(() => useOwnCollaboratorDashboard())
    await waitFor(() => expect(result.current.error).toBe('Dashboard temporalmente no disponible.'))
    expect(result.current.dashboard).toBeNull()

    act(() => result.current.reload())
    await waitFor(() => expect(result.current.dashboard).toEqual(emptyDashboard))
    expect(getMyCollaboratorDashboard).toHaveBeenCalledTimes(2)
  })

  it('hides a previous owner dashboard and ignores its late response', async () => {
    let resolvePrevious!: (data: CollaboratorDashboard) => void
    vi.mocked(getMyCollaboratorDashboard)
      .mockImplementationOnce(() => new Promise((resolve) => { resolvePrevious = resolve }))
      .mockResolvedValueOnce({ ...emptyDashboard, solicitudes_pendientes: 4 })
    const { result, rerender } = renderHook(() => useOwnCollaboratorDashboard())

    auth.user = { userId: 'owner-b', role: 'COLABORADOR' }
    rerender()
    await waitFor(() => expect(result.current.dashboard?.solicitudes_pendientes).toBe(4))
    await act(async () => resolvePrevious({ ...emptyDashboard, solicitudes_pendientes: 99 }))
    expect(result.current.dashboard?.solicitudes_pendientes).toBe(4)

    auth.user = null
    rerender()
    expect(result.current.dashboard).toBeNull()
    expect(result.current.isLoading).toBe(true)
  })
})
