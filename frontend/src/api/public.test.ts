import { afterEach, describe, expect, it, vi } from 'vitest'
import { getCurrentLegalDocuments, registerAccount, verifyEmail } from './public'

afterEach(() => vi.unstubAllGlobals())

describe('public SAFE API client', () => {
  it('loads only the current published legal documents', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: 'doc-1', type: 'TERMINOS' }]), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCurrentLegalDocuments()).resolves.toEqual([{ id: 'doc-1', type: 'TERMINOS' }])
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/legal/documents/current', undefined)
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
      body: JSON.stringify({ token: 'opaque-token-value' }),
    })
  })
})
