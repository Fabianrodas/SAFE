import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { loginAccount, updateAccountPreferences } from './identity'

afterEach(() => vi.restoreAllMocks())

describe('identity domain client', () => {
  it('sends login and preference changes through typed routes', async () => {
    const response = new Response(null, { status: 200 })
    const post = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response } as never)
    const patch = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({ data: {}, response } as never)

    await loginAccount('empresa@safe.ec', 'password', true, '123456')
    await updateAccountPreferences({ tema: 'OSCURO' } as never)

    expect(post).toHaveBeenCalledWith('/api/v1/auth/login', {
      body: { correo: 'empresa@safe.ec', password: 'password', recordarme: true, mfa_code: '123456' },
    })
    expect(patch).toHaveBeenCalledWith('/api/v1/account/preferences', { body: { tema: 'OSCURO' } })
  })
})