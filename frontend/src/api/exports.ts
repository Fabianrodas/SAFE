import { ApiRequestError } from './client'
import type { CompanyExportKind } from './public'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

async function downloadJsonExport(path: string): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(
      `${API_BASE_URL}${path}`,
      { credentials: 'include', headers: { Accept: 'application/json' } },
    )
  } catch {
    throw new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  }

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null)
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiRequestError(
      error?.message ?? 'No pudimos completar la exportación. Intenta nuevamente.',
      error?.code ?? 'REQUEST_FAILED',
      response.status,
    )
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    throw new ApiRequestError(
      'El servidor no devolvió un archivo JSON válido.',
      'EXPORT_INVALID_RESPONSE',
      response.status,
    )
  }
  return response.blob()
}

export function getCompanyExport(companyId: string, kind: CompanyExportKind): Promise<Blob> {
  return downloadJsonExport(`/companies/${encodeURIComponent(companyId)}/exports/${kind}`)
}

export function getAccountExport(): Promise<Blob> {
  return downloadJsonExport('/account/export')
}
