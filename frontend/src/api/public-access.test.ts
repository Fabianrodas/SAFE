import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { getCurrentLegalDocuments, submitPublicContactRequest } from './public-access'

afterEach(() => vi.restoreAllMocks())

describe('public access client', () => {
  it('uses generated contracts for legal documents and idempotent contact requests', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: [], response } as never)
    const post = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response } as never)
    const payload = { nombres: 'Ana', apellidos: 'Paz', empresa: 'Tienda', correo: 'ana@example.ec', intereses: [], mensaje: 'Consulta', documento_privacidad_id: 'doc-1', consentimiento_privacidad: true }

    await getCurrentLegalDocuments()
    await submitPublicContactRequest(payload as never, 'request-key')

    expect(get).toHaveBeenCalledWith('/api/v1/legal/documents/current')
    expect(post).toHaveBeenCalledWith('/api/v1/public/contact-requests', {
      params: { header: { 'Idempotency-Key': 'request-key' } }, body: payload,
    })
  })
})