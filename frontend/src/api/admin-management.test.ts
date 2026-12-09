import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { getAdminManagedUsers, updateAdminManagedUserState } from './admin-management'

afterEach(() => vi.restoreAllMocks())

describe('admin management client', () => {
  it('normalizes list filters and sends account state changes through generated routes', async () => {
    const response = new Response(null, { status: 200 })
    const get = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { items: [] }, response } as never)
    const patch = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({ data: {}, response } as never)

    await getAdminManagedUsers({ page: 2, pageSize: 20, q: '  Ana  ', withoutCompany: true })
    await updateAdminManagedUserState('user-1', 'SUSPENDIDO')

    expect(get).toHaveBeenCalledWith('/api/v1/admin/management/users', {
      params: { query: { page: 2, page_size: 20, q: 'Ana', estado: undefined, sin_empresa: true } },
    })
    expect(patch).toHaveBeenCalledWith('/api/v1/admin/management/users/{user_id}/state', {
      params: { path: { user_id: 'user-1' } }, body: { estado: 'SUSPENDIDO' },
    })
  })
})