import { ApiRequestError, apiClient, getCsrfToken } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { components } from './generated/schema'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export type LocalEmailRouteKind = 'verificacion' | 'activacion-colaborador' | 'restablecimiento'
type LocalEmailRouteResponse = { ruta: string }
type LocalProfessionalApplicationNotice = { asunto: string; mensaje: string }
export type LegalDocument = components['schemas']['LegalDocument']
export type PublicContactRequestInput = components['schemas']['PublicContactInput']
export type PublicContactRequestReceipt = components['schemas']['PublicContactReceipt']
export type ProfessionalApplicationInput = {
  nombres: string
  apellidos: string
  correo: string
  telefono: string
  pais?: string
  ciudad?: string
  area_especializacion: string
  especialidad_principal?: string
  trabajo_actual?: string
  numero_licencia?: string
  entidad_emisora?: string
  como_llego_safe?: string
  descripcion_profesional: string
  modalidad_atencion: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  tarifa_referencial?: string
  dias_disponibles: number[]
  hora_inicio_referencial?: string
  hora_fin_referencial?: string
  acepta_validacion: boolean
  acepta_terminos: boolean
}
export type ProfessionalApplicationUploads = { cv: File; credencial?: File | null; foto?: File | null }
export type ProfessionalApplicationResponse = components['schemas']['ProfessionalApplicationResponse']

type ErrorEnvelope = { error?: { code?: string; message?: string; field_errors?: Record<string, string[]> } }

async function getLocalMailboxResponse<T>(path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(API_BASE_URL + path, { credentials: 'include', headers: { Accept: 'application/json' } })
  } catch {
    throw new ApiRequestError('No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.', 'NETWORK_ERROR', 0)
  }
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (payload as ErrorEnvelope | null)?.error
    throw new ApiRequestError(error?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.', error?.code ?? 'REQUEST_FAILED', response.status, error?.field_errors)
  }
  return payload as T
}

export function getLocalVerificationLink(correo: string): Promise<LocalEmailRouteResponse> {
  return getLocalEmailRoute(correo, 'verificacion')
}

export function getLocalEmailRoute(correo: string, kind: LocalEmailRouteKind): Promise<LocalEmailRouteResponse> {
  const query = new URLSearchParams({ correo }).toString()
  return getLocalMailboxResponse('/dev/correos/' + kind + '?' + query)
}

export function getLocalProfessionalApplicationNotice(correo: string): Promise<LocalProfessionalApplicationNotice> {
  const query = new URLSearchParams({ correo }).toString()
  return getLocalMailboxResponse('/dev/correos/aviso-postulacion?' + query)
}

export function getCurrentLegalDocuments(): Promise<LegalDocument[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/legal/documents/current'))
}

export function submitPublicContactRequest(
  payload: PublicContactRequestInput,
  idempotencyKey: string,
): Promise<PublicContactRequestReceipt> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/public/contact-requests', {
    params: { header: { 'Idempotency-Key': idempotencyKey } },
    body: payload,
  }))
}

export async function submitProfessionalApplication(
  payload: ProfessionalApplicationInput,
  uploads: ProfessionalApplicationUploads,
): Promise<ProfessionalApplicationResponse> {
  const csrfToken = await getCsrfToken()
  const form = new FormData()
  const optionalFields = [
    'pais', 'ciudad', 'especialidad_principal', 'trabajo_actual', 'numero_licencia',
    'entidad_emisora', 'como_llego_safe', 'tarifa_referencial', 'hora_inicio_referencial',
    'hora_fin_referencial',
  ] as const
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'dias_disponibles') {
      form.append(key, JSON.stringify(value))
    } else if (optionalFields.includes(key as (typeof optionalFields)[number]) && value === '') {
      continue
    } else {
      form.append(key, String(value))
    }
  }
  form.append('cv', uploads.cv)
  if (uploads.credencial) form.append('credencial', uploads.credencial)
  if (uploads.foto) form.append('foto', uploads.foto)

  let response: Response
  try {
    response = await fetch(API_BASE_URL + '/professional-applications', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
      body: form,
    })
  } catch {
    throw new ApiRequestError('No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.', 'NETWORK_ERROR', 0)
  }
  const result: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (result as ErrorEnvelope | null)?.error
    throw new ApiRequestError(error?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.', error?.code ?? 'REQUEST_FAILED', response.status, error?.field_errors)
  }
  return result as ProfessionalApplicationResponse
}