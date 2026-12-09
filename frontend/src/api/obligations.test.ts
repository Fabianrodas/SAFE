import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { getCompanyObligations, updateCompanyObligationReminder } from './obligations'

afterEach(() => vi.restoreAllMocks())

describe('obligations domain client', () => {
  it('uses the generated routes and request parameters', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { items: [] }, response } as never)
    const patch = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({ data: {}, response } as never)

    await getCompanyObligations('company-1', '2026-01-01', '2026-12-31', '2026-04-12')
    await updateCompanyObligationReminder('company-1', 'obligation-1', true, 5)

    expect(get).toHaveBeenCalledWith('/api/v1/companies/{company_id}/obligations', {
      params: {
        path: { company_id: 'company-1' },
        query: { fecha_limite_desde: '2026-01-01', fecha_limite_hasta: '2026-12-31', as_of: '2026-04-12' },
      },
    })
    expect(patch).toHaveBeenCalledWith('/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder', {
      params: { path: { company_id: 'company-1', obligation_id: 'obligation-1' } },
      body: { activo: true, dias_anticipacion: 5 },
    })
  })
})