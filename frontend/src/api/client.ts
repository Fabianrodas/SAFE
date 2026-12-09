import createClient, { type Client, type Middleware } from 'openapi-fetch'
import type { paths } from './generated/schema'

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

const API_VERSION_PATH = '/api/v1'
const configuredClientBaseUrl = API_BASE_URL.endsWith(API_VERSION_PATH)
  ? API_BASE_URL.slice(0, -API_VERSION_PATH.length)
  : API_BASE_URL
const clientBaseUrl = configuredClientBaseUrl || globalThis.location?.origin || ''

// EMP-01: la empresa que muestra esta pestaña. El servidor rechaza (409 ACTIVE_COMPANY_CHANGED)
// si otra pestaña cambió la empresa activa de la sesión.
let tabCompanyId: string | null = null

export function setTabCompanyId(id: string | null): void {
  tabCompanyId = id
}

export function getTabCompanyId(): string | null {
  return tabCompanyId
}

const middleware: Middleware = {
  async onRequest({ request, schemaPath }) {
    const method = request.method.toUpperCase()
    const headers = new Headers(request.headers)
    if (tabCompanyId
      && schemaPath !== '/api/v1/companies/{company_id}/activate'
      && schemaPath !== '/api/v1/auth/logout') {
      headers.set('X-Empresa-Id', tabCompanyId)
    }
    if (method !== 'GET' && method !== 'HEAD') headers.set('X-CSRF-Token', await getCsrfToken())
    return new Request(request, { credentials: 'include', headers })
  },
  onError({ error }) {
    if (error instanceof ApiRequestError) return error
    return new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  },
}

export async function getCsrfToken(): Promise<string> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/security/csrf-token`, { credentials: 'include' })
  } catch {
    throw new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  }

  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (payload as ErrorEnvelope | null)?.error
    throw new ApiRequestError(
      error?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
      error?.code ?? 'REQUEST_FAILED',
      response.status,
    )
  }

  return (payload as { csrf_token: string }).csrf_token
}

export const apiClient: Client<paths> = createClient<paths>({
  baseUrl: clientBaseUrl,
  credentials: 'include',
  fetch: request => globalThis.fetch(request),
})
apiClient.use(middleware)

type ErrorEnvelope = { error?: { message?: string; code?: string; field_errors?: Record<string, string[]> } }
type ApiRequestResult = { data?: unknown; error?: unknown; response: Response }

/** Compatibility adapter for existing domain methods that use path strings. */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toLowerCase()
  try {
    const request = apiClient.request as unknown as (
      method: string,
      path: string,
      init: RequestInit,
    ) => Promise<ApiRequestResult>
    const body = typeof init.body === 'string'
      ? parseJsonBody(init.body)
      : init.body
    const result = await request(method, path, { ...init, body } as RequestInit)
    if (result.error !== undefined) {
      const error = result.error as ErrorEnvelope | string
      const envelope = typeof error === 'object' && error !== null ? error.error : undefined
      throw new ApiRequestError(
        envelope?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
        envelope?.code ?? 'REQUEST_FAILED',
        result.response.status,
        envelope?.field_errors,
      )
    }
    return result.data as T
  } catch (error) {
    if (error instanceof ApiRequestError) throw error
    throw new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  }
}

function parseJsonBody(body: string): unknown {
  try {
    return JSON.parse(body) as unknown
  } catch {
    return body
  }
}
