import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { activateOwnedCompany, registerCompany } from './companies'

afterEach(() => vi.restoreAllMocks())

describe('company domain client', () => {
  it('registers and activates through generated routes', async () => {
    const response = new Response(null, { status: 201 })
    const post = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response } as never)
    const payload = { razon_social: 'SAFE Demo' }

    await registerCompany(payload as never)
    await activateOwnedCompany('company / one')

    expect(post).toHaveBeenNthCalledWith(1, '/api/v1/companies', { body: payload })
    expect(post).toHaveBeenNthCalledWith(2, '/api/v1/companies/{company_id}/activate', {
      params: { path: { company_id: 'company / one' } },
    })
  })
})