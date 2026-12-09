import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { getMyCollaboratorRequests, createMyCollaboratorService } from './collaborators'

afterEach(() => vi.restoreAllMocks())

describe('collaborator domain client', () => {
  it('keeps request pagination and idempotency headers on generated routes', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { items: [] }, response } as never)
    const post = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response } as never)

    await getMyCollaboratorRequests(3)
    await createMyCollaboratorService({ nombre: 'Asesoría', descripcion: null, duracion_estimada_minutos: 60, tarifa_referencial: '20.00', modalidad: 'VIRTUAL', icon_key: 'business' }, 'key-1')

    expect(get).toHaveBeenCalledWith('/api/v1/collaborators/me/requests', { params: { query: { page: 3, page_size: 50 } } })
    expect(post).toHaveBeenCalledWith('/api/v1/collaborators/me/services', {
      params: { header: { 'Idempotency-Key': 'key-1' } },
      body: { nombre: 'Asesoría', descripcion: null, duracion_estimada_minutos: 60, tarifa_referencial: '20.00', modalidad: 'VIRTUAL', icon_key: 'business' },
    })
  })
})