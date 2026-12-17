import { ApiRequestError, apiClient, getCsrfToken, getTabCompanyId } from './client'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type FinancialImportPreview = components['schemas']['VistaPreviaImportacion']
/** Respuestas de la persona; viajan como JSON junto a los archivos. */
export type FinancialImportOptions = {
  acumulado?: boolean
  periodo?: string
  decimal?: '.' | ','
  asignaciones?: Record<string, string>
}
export type FinancialImportSave = components['schemas']['GuardarImportacion']
export type FinancialImportResult = components['schemas']['ImportacionGuardada']

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

async function solicitar(ruta: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers)
  const empresa = getTabCompanyId()
  if (empresa) headers.set('X-Empresa-Id', empresa)
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${ruta}`, { ...init, headers, credentials: 'include' })
  } catch {
    throw new ApiRequestError('No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.', 'NETWORK_ERROR', 0)
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null)
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiRequestError(error?.message ?? 'No pudimos leer los archivos.', error?.code ?? 'REQUEST_FAILED', response.status)
  }
  return response
}

const base = (companyId: string) => `/companies/${encodeURIComponent(companyId)}/financial-imports`

export async function downloadFinancialImportTemplate(companyId: string): Promise<Blob> {
  return (await solicitar(`${base(companyId)}/template`, {})).blob()
}

export async function previewFinancialImport(
  companyId: string,
  files: File[],
  options: FinancialImportOptions,
): Promise<FinancialImportPreview> {
  const form = new FormData()
  for (const file of files) form.append('archivos', file, file.name)
  form.append('opciones', JSON.stringify(options))
  const csrf = await getCsrfToken()
  const response = await solicitar(`${base(companyId)}/preview`, {
    method: 'POST', body: form, headers: { Accept: 'application/json', 'X-CSRF-Token': csrf },
  })
  return response.json() as Promise<FinancialImportPreview>
}

export function saveFinancialImport(companyId: string, payload: FinancialImportSave): Promise<FinancialImportResult> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/financial-imports',
    { params: { path: { company_id: companyId } }, body: payload },
  ))
}
