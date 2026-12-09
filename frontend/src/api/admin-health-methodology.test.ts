import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { getAdminHealthMethodology, updateAdminHealthMethodology } from './admin'

afterEach(() => vi.restoreAllMocks())

describe('admin health methodology client', () => {
  it('uses the generated GET and PUT contracts', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: {}, response } as never)
    const put = vi.spyOn(apiClient, 'PUT').mockResolvedValue({ data: {}, response } as never)

    await getAdminHealthMethodology()
    await updateAdminHealthMethodology({ validada: true, puntos_amarillo: 70 })

    expect(get).toHaveBeenCalledWith('/api/v1/admin/financial-catalog/health-methodology')
    expect(put).toHaveBeenCalledWith('/api/v1/admin/financial-catalog/health-methodology', {
      body: { validada: true, puntos_amarillo: 70 },
    })
  })
})