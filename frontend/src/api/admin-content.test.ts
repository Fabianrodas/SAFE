import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { createAdminCommunication, getAdminCommunications } from './admin-content'

afterEach(() => vi.restoreAllMocks())

describe('admin content client', () => {
  it('uses the generated communications routes', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: [], response } as never)
    const post = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response } as never)
    const payload = { titulo: 'Aviso', contenido: 'Contenido', audiencia: 'EMPRESA' }

    await getAdminCommunications()
    await createAdminCommunication(payload as never)

    expect(get).toHaveBeenCalledWith('/api/v1/admin/communications')
    expect(post).toHaveBeenCalledWith('/api/v1/admin/communications', { body: payload })
  })
})