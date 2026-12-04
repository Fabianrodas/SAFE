import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getMyCollaboratorRequest,
  getMyCollaboratorRequests,
  type CollaboratorRequestDto,
  type CollaboratorRequestsPage,
} from '@/api/public'
import { useOwnCollaboratorRequest, useOwnCollaboratorRequests } from './use-own-collaborator-requests'

const auth = vi.hoisted(() => ({ user: { userId: 'owner-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({ getMyCollaboratorRequest: vi.fn(), getMyCollaboratorRequests: vi.fn() }))

const dto: CollaboratorRequestDto = {
  id: 'request-a', estado: 'ENVIADA', fecha_preferida: '2030-04-05', hora_preferida: '09:30:00',
  descripcion: 'Necesito apoyo.', monto_cotizado: '67.25', moneda: 'USD',
  created_at: '2030-03-30T09:00:00Z', fecha_respuesta: null, respuesta_expira_at: null,
  motivo_rechazo: null, motivo_cancelacion: null,
  contacto_liberado_at: null, conflicto_horario: false,
  empresa: { nombre: 'Empresa A', contacto: null },
  servicio: { id: 'service-a', nombre: 'Diagnóstico', descripcion: null, duracion_estimada_minutos: 60, modalidad: 'VIRTUAL' },
  cita: null,
}
const page = (items: CollaboratorRequestDto[], current: number, totalPages: number): CollaboratorRequestsPage => ({
  items, total: 51, page: current, page_size: 50, total_pages: totalPages,
})

describe('owned collaborator requests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'owner-a', role: 'COLABORADOR' }
  })

  it('loads every page and maps server DTOs before exposing the list', async () => {
    vi.mocked(getMyCollaboratorRequests).mockImplementation(async (number) =>
      number === 1 ? page(Array.from({ length: 50 }, (_, i) => ({ ...dto, id: `request-${i}` })), 1, 2) : page([{ ...dto, id: 'request-last' }], 2, 2),
    )
    const { result } = renderHook(() => useOwnCollaboratorRequests())
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.requests).toHaveLength(51)
    expect(result.current.requests[50]?.id).toBe('request-last')
    expect(result.current.requests[0]?.horaPreferida).toBe('09:30')
    expect(getMyCollaboratorRequests).toHaveBeenNthCalledWith(2, 2)
  })

  it('does not present a partial first page when a later page fails, and retries from page one', async () => {
    vi.mocked(getMyCollaboratorRequests)
      .mockResolvedValueOnce(page([dto], 1, 2))
      .mockRejectedValueOnce(new Error('La segunda página no está disponible.'))
      .mockResolvedValueOnce(page([dto], 1, 1))
    const { result } = renderHook(() => useOwnCollaboratorRequests())
    await waitFor(() => expect(result.current.error).toBe('La segunda página no está disponible.'))
    expect(result.current.requests).toEqual([])
    await act(async () => result.current.reload())
    await waitFor(() => expect(result.current.error).toBeNull())
    expect(result.current.requests).toHaveLength(1)
    expect(getMyCollaboratorRequests).toHaveBeenCalledTimes(3)
  })

  it('clears another owner immediately and ignores a response that resolves after the owner changes', async () => {
    let resolveOld!: (value: CollaboratorRequestsPage) => void
    vi.mocked(getMyCollaboratorRequests)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
      .mockResolvedValue(page([{ ...dto, id: 'owner-b-request' }], 1, 1))
    const { result, rerender } = renderHook(() => useOwnCollaboratorRequests())
    auth.user = { userId: 'owner-b', role: 'COLABORADOR' }
    rerender()
    await waitFor(() => expect(result.current.requests[0]?.id).toBe('owner-b-request'))
    await act(async () => resolveOld(page([{ ...dto, id: 'owner-a-private' }], 1, 1)))
    expect(result.current.requests[0]?.id).toBe('owner-b-request')
    auth.user = { userId: 'company-user', role: 'EMPRESA' }
    rerender()
    expect(result.current.requests).toEqual([])
  })

  it('loads a deep-linked request from the owner-scoped detail endpoint', async () => {
    vi.mocked(getMyCollaboratorRequest).mockResolvedValue(dto)
    const { result } = renderHook(() => useOwnCollaboratorRequest('request-a'))
    await waitFor(() => expect(result.current.request?.id).toBe('request-a'))
    expect(getMyCollaboratorRequest).toHaveBeenCalledWith('request-a')
  })
})
