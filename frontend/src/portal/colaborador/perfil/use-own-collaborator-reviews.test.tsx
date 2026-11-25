import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMarketplaceProfessionalReviews } from '@/api/public'
import { useOwnCollaboratorReviews } from './use-own-collaborator-reviews'

const auth = vi.hoisted(() => ({
  user: { userId: 'owner-a', role: 'COLABORADOR' } as { userId: string; role: string } | null,
}))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({ getMarketplaceProfessionalReviews: vi.fn() }))

const first = {
  items: Array.from({ length: 2 }, (_, index) => ({
    id: `review-${index + 1}`,
    autor_empresa: `Empresa ${index + 1}`,
    calificacion: (index === 0 ? 5 : 4) as 4 | 5,
    comentario: `Comentario ${index + 1}`,
    fecha: '2026-11-23',
  })),
  total: 3,
  page: 1,
  page_size: 2,
  total_pages: 2,
}
const second = {
  ...first,
  items: [{ id: 'review-3', autor_empresa: 'Empresa 3', calificacion: 5 as const, comentario: 'Comentario 3', fecha: '2026-11-22' }],
  page: 2,
}

describe('useOwnCollaboratorReviews', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'owner-a', role: 'COLABORADOR' }
  })

  it('carga y normaliza todas las páginas de reseñas publicadas del perfil propio', async () => {
    vi.mocked(getMarketplaceProfessionalReviews).mockImplementation(async (_id, query) => query.page === 1 ? first : second)
    const { result } = renderHook(() => useOwnCollaboratorReviews('profile-a'))

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.reviews).toHaveLength(3)
    expect(result.current.reviews[0]).toEqual({
      id: 'review-1', colaboradorId: 'profile-a', autorEmpresa: 'Empresa 1',
      calificacion: 5, comentario: 'Comentario 1', fecha: '2026-11-23', estado: 'PUBLICADA',
    })
    expect(getMarketplaceProfessionalReviews).toHaveBeenNthCalledWith(2, 'profile-a', {
      orden: 'RECIENTES', page: 2, pageSize: 24,
    })
  })

  it('no presenta reseñas parciales si falla una página', async () => {
    vi.mocked(getMarketplaceProfessionalReviews).mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('Página no disponible'))
    const { result } = renderHook(() => useOwnCollaboratorReviews('profile-a'))

    await waitFor(() => expect(result.current.error).toBe('Página no disponible'))
    expect(result.current.reviews).toEqual([])
  })

  it('oculta reseñas al cerrar sesión y descarta una respuesta del dueño anterior', async () => {
    let resolveOld!: (value: typeof first) => void
    vi.mocked(getMarketplaceProfessionalReviews)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
      .mockResolvedValue({ ...first, total: 1, total_pages: 1, items: [
        { ...first.items[0]!, id: 'owner-b-review', autor_empresa: 'Empresa B' },
      ] })
    const { result, rerender } = renderHook(({ id }) => useOwnCollaboratorReviews(id), { initialProps: { id: 'profile-a' } })

    auth.user = { userId: 'owner-b', role: 'COLABORADOR' }
    rerender({ id: 'profile-b' })
    await waitFor(() => expect(result.current.reviews[0]?.id).toBe('owner-b-review'))
    await act(async () => resolveOld(first))
    expect(result.current.reviews[0]?.id).toBe('owner-b-review')

    auth.user = null
    rerender({ id: 'profile-b' })
    expect(result.current.reviews).toEqual([])
  })
})
