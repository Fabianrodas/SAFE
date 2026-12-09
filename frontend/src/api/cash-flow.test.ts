import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { getCompanyCashFlow, recordCashSettlement } from './cash-flow'

afterEach(() => vi.restoreAllMocks())

describe('cash flow domain client', () => {
  it('uses generated company routes and settlement payloads', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { movimientos: [] }, response } as never)
    const post = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response } as never)

    await getCompanyCashFlow('company-1', { fecha_corte: '2026-04-12', tipo: 'COBRO' })
    await recordCashSettlement('company-1', 'movement-1', { monto: '20.00', fecha_efectiva: '2026-04-12' })

    expect(get).toHaveBeenCalledWith('/api/v1/companies/{company_id}/cash-flow', {
      params: { path: { company_id: 'company-1' }, query: { fecha_corte: '2026-04-12', tipo: 'COBRO' } },
    })
    expect(post).toHaveBeenCalledWith('/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/settlements', {
      params: { path: { company_id: 'company-1', movement_id: 'movement-1' } },
      body: { monto: '20.00', fecha_efectiva: '2026-04-12' },
    })
  })
})