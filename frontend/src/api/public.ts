export type LegalDocument = {
  id: string
  type: string
  title: string
  version: string
  content: string | null
  url: string | null
  published_on: string | null
  effective_from: string | null
  effective_until: string | null
}

export type RegistrationRequest = {
  nombres: string
  apellidos: string
  correo: string
  password: string
  legal_document_ids: string[]
}

export type RegistrationResponse = {
  user_id: string
  email: string
  role: 'EMPRESA'
  email_verified: boolean
}

export type SessionUser = {
  user_id: string
  email: string
  nombres: string
  apellidos: string
  telefono: string
  pais: string
  ciudad: string
  role: 'EMPRESA' | 'COLABORADOR' | 'ADMIN'
  mfa_enabled: boolean
  permissions: string[]
  profile_state: string
  active_company_id: string | null
  collaborator_id: string | null
}

export type LoginResponse = { user: SessionUser }

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: 'include' })
  } catch {
    throw new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  }

  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiRequestError(
      error?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
      error?.code ?? 'REQUEST_FAILED',
      response.status,
    )
  }
  return payload as T
}

export function getCurrentLegalDocuments(): Promise<LegalDocument[]> {
  return request<LegalDocument[]>('/legal/documents/current')
}

export function registerAccount(payload: RegistrationRequest): Promise<RegistrationResponse> {
  return request<RegistrationResponse>('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function verifyEmail(token: string): Promise<{ email_verified: true }> {
  return request<{ email_verified: true }>('/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ token }),
  })
}

export function getCurrentUser(): Promise<LoginResponse> {
  return request<LoginResponse>('/auth/me')
}

async function getCsrfToken(): Promise<string> {
  const response = await request<{ csrf_token: string }>('/security/csrf-token')
  return response.csrf_token
}

export async function loginAccount(
  correo: string,
  password: string,
  recordarme: boolean,
): Promise<LoginResponse> {
  const csrfToken = await getCsrfToken()
  return request<LoginResponse>('/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ correo, password, recordarme }),
  })
}

export async function logoutAccount(): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/auth/logout', {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
  })
}
