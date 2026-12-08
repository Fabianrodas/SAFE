import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, setTabCompanyId } from './client'

afterEach(() => vi.unstubAllGlobals())

describe('typed API client adapter', () => {
  it('includes cookies and does not fetch a CSRF token for GET requests', async () => {
    const payload = { id: 'account-1' }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest<typeof payload>('/api/v1/account')).resolves.toEqual(payload)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toMatchObject({ method: 'GET', credentials: 'include' })
  })

  it('fetches a CSRF token and attaches it to POST requests', async () => {
    const payload = { ok: true }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-current' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest<typeof payload>('/api/v1/account', {
      method: 'POST',
      body: JSON.stringify({ name: 'Ada' }),
    })).resolves.toEqual(payload)

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/security/csrf-token', { credentials: 'include' })
    expect(fetchMock.mock.calls[1]?.[0]).toMatchObject({
      method: 'POST',
      credentials: 'include',
    })
    expect(new Headers(fetchMock.mock.calls[1]?.[0].headers).get('X-CSRF-Token')).toBe('csrf-current')
    expect(await fetchMock.mock.calls[1]?.[0].text()).toBe(JSON.stringify({ name: 'Ada' }))
  })

  it('returns undefined for a 204 response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest('/api/v1/account')).resolves.toBeUndefined()
  })

  it('returns undefined for an empty successful response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest('/api/v1/account')).resolves.toBeUndefined()
  })

  it('normalizes an API error envelope', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { message: 'No autorizado', code: 'NOT_ALLOWED' },
    }), { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest('/api/v1/account')).rejects.toMatchObject({
      name: 'ApiRequestError', message: 'No autorizado', code: 'NOT_ALLOWED', status: 403,
    })
  })

  it('uses the existing fallback for an unrecognized error response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('oops', { status: 500 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest('/api/v1/account')).rejects.toMatchObject({
      name: 'ApiRequestError',
      message: 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
      code: 'REQUEST_FAILED',
      status: 500,
    })
  })

  it('normalizes network failures with the existing Spanish message and code', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiRequest('/api/v1/account')).rejects.toMatchObject({
      name: 'ApiRequestError',
      message: 'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      code: 'NETWORK_ERROR',
      status: 0,
    })
  })

  it('envía la empresa de la pestaña cuando hay una', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })))
    vi.stubGlobal('fetch', fetchMock)

    setTabCompanyId('empresa-1')
    await apiRequest('/api/v1/account')
    setTabCompanyId(null)
    await apiRequest('/api/v1/account')

    expect((fetchMock.mock.calls[0]?.[0] as Request).headers.get('X-Empresa-Id')).toBe('empresa-1')
    expect((fetchMock.mock.calls[1]?.[0] as Request).headers.get('X-Empresa-Id')).toBeNull()
  })
})
