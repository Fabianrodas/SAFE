import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMyCollaboratorServices, type CollaboratorServicesPage } from '@/api/public'
import { useOwnCollaboratorServices } from './use-own-collaborator-services'

const auth = vi.hoisted(() => ({ user: { userId: 'owner-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({ getMyCollaboratorServices: vi.fn() }))
const mixed = {
  id: 'legacy', colaborador_id: 'owner-a', nombre: 'Antiguo', descripcion: null,
  duracion_estimada_minutos: null, tarifa_referencial: '0.00', moneda: 'USD' as const,
  modalidad: 'AMBAS' as const, icon_key: 'accounting' as const, activo: true,
}
const first: CollaboratorServicesPage = { items: Array.from({ length: 100 }, (_, i) => ({ ...mixed, id: `legacy-${i}` })), total: 101, page: 1, page_size: 100 }
const second: CollaboratorServicesPage = { ...first, items: [{ ...mixed, id: 'reservable', modalidad: 'VIRTUAL' }], page: 2 }

describe('owned service pagination and session isolation', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.user = { userId: 'owner-a', role: 'COLABORADOR' } })

  it('loads every active page so legacy mixed entries do not hide a later reservable service', async () => {
    vi.mocked(getMyCollaboratorServices).mockImplementation(async (page) => page === 1 ? first : second)
    const { result } = renderHook(() => useOwnCollaboratorServices(true, 1, true))
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.services).toHaveLength(101)
    expect(result.current.services[result.current.services.length - 1]?.id).toBe('reservable')
    expect(getMyCollaboratorServices).toHaveBeenNthCalledWith(2, 2, true)
  })

  it('reports later page failures instead of presenting a partial profile', async () => {
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('Segunda página no disponible'))
    const { result } = renderHook(() => useOwnCollaboratorServices(true, 1, true))
    await waitFor(() => expect(result.current.error).toBe('Segunda página no disponible'))
    expect(result.current.services).toEqual([])
  })

  it('hides owned records immediately on logout and ignores a stale response after changing owner', async () => {
    let resolveOld!: (value: CollaboratorServicesPage) => void
    vi.mocked(getMyCollaboratorServices).mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
      .mockResolvedValue({ ...second, items: [{ ...mixed, id: 'owner-b-service', colaborador_id: 'owner-b' }], total: 1 })
    const { result, rerender } = renderHook(() => useOwnCollaboratorServices())
    auth.user = { userId: 'owner-b', role: 'COLABORADOR' }; rerender()
    await waitFor(() => expect(result.current.services[0]?.id).toBe('owner-b-service'))
    await act(async () => resolveOld(first))
    expect(result.current.services[0]?.id).toBe('owner-b-service')
    auth.user = null; rerender()
    expect(result.current.services).toEqual([])
  })
})
