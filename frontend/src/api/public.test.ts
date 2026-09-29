import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getCurrentLegalDocuments,
  getCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  verifyEmail,
} from './public'

afterEach(() => vi.unstubAllGlobals())

describe('public SAFE API client', () => {
  it('loads only the current published legal documents', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: 'doc-1', type: 'TERMINOS' }]), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCurrentLegalDocuments()).resolves.toEqual([{ id: 'doc-1', type: 'TERMINOS' }])
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/legal/documents/current', {
      credentials: 'include',
    })
  })

  it('sends registration fields and preserves stable API errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'EMAIL_ALREADY_REGISTERED', message: 'Este correo ya está registrado.' },
        }),
        { status: 409 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const payload = {
      nombres: 'Ana',
      apellidos: 'Prueba',
      correo: 'ana@example.org',
      password: 'CorrectHorseBattery123!',
      legal_document_ids: ['doc-terms', 'doc-privacy'],
    }

    await expect(registerAccount(payload)).rejects.toMatchObject({
      name: 'ApiRequestError',
      code: 'EMAIL_ALREADY_REGISTERED',
      status: 409,
      message: 'Este correo ya está registrado.',
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    })
  })

  it('sends the verification token only in the POST body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ email_verified: true }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(verifyEmail('opaque-token-value')).resolves.toEqual({ email_verified: true })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ token: 'opaque-token-value' }),
    })
  })

  it('obtains CSRF before login and sends credentials without storing tokens', async () => {
    const session = { user: { email: 'ana@example.org', role: 'EMPRESA' } }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-value' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(session), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(loginAccount('ana@example.org', 'CorrectHorseBattery123!', true)).resolves.toEqual(session)
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/security/csrf-token', {
      credentials: 'include',
    })
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': 'csrf-value',
      },
      credentials: 'include',
      body: JSON.stringify({ correo: 'ana@example.org', password: 'CorrectHorseBattery123!', recordarme: true }),
    })
    expect(localStorage.length).toBe(0)
  })

  it('restores /me with cookies and obtains CSRF to revoke only the current session', async () => {
    const identity = { user: { email: 'ana@example.org', role: 'EMPRESA' } }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(identity), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-again' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCurrentUser()).resolves.toEqual(identity)
    await expect(logoutAccount()).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/auth/me', { credentials: 'include' })
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/v1/auth/logout', {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-CSRF-Token': 'csrf-again' },
      credentials: 'include',
    })
  })
})
