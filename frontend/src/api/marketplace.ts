import { apiClient, getTabCompanyId } from './client'
import { createCompanyRequests } from './company-requests'
import { getCompanyOpenApiResponse } from './response'

export type MarketplaceSort =
  | 'RELEVANCIA'
  | 'MEJOR_CALIFICADOS'
  | 'MAS_RESENAS'
  | 'MENOR_PRECIO'
  | 'MAYOR_EXPERIENCIA'

export type MarketplaceProfessionalDto = {
  id: string
  nombres: string
  apellidos: string
  area_especializacion: string
  profesion: string
  trabajo_actual: string | null
  descripcion_profesional: string
  modalidad_atencion: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  pais_atencion: string
  ciudad_atencion: string
  zona_horaria: string
  tarifa_referencial: number
  anios_experiencia: number
  cv_visible: boolean
  estado_disponibilidad: 'DISPONIBLE'
  visible_marketplace: true
  estado: 'ACTIVO'
  especialidad_ids: string[]
  especialidad_principal_id: string | null
  calificacion_promedio: number
  cantidad_resenas: number
  tiene_servicios_activos: boolean
}

export type MarketplaceSpecialtyDto = {
  id: string
  codigo: string
  nombre: string
  categoria: string | null
}

export type MarketplaceSearchResponse = {
  items: MarketplaceProfessionalDto[]
  featured: MarketplaceProfessionalDto[]
  especialidades: MarketplaceSpecialtyDto[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export type MarketplaceProfileResponse = {
  profesional: MarketplaceProfessionalDto & {
    cv_url: string | null
    foto_perfil_url: string | null
  }
  especialidades: MarketplaceSpecialtyDto[]
  servicios: {
    id: string
    nombre: string
    descripcion: string | null
    duracion_estimada_minutos: number | null
    tarifa_referencial: string
    moneda: 'USD'
    modalidad: 'VIRTUAL' | 'PRESENCIAL'
  }[]
  horarios: {
    id: string
    dia_semana: number
    hora_inicio: string
    hora_fin: string
    modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  }[]
}

export type MarketplaceReviewsResponse = {
  items: {
    id: string
    autor_empresa: string
    calificacion: 1 | 2 | 3 | 4 | 5
    comentario: string
    fecha: string
  }[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export type MarketplaceAvailabilityResponse = {
  zona_horaria: string
  fecha_desde: string
  fecha_hasta: string
  dias: {
    fecha: string
    slots: { hora_inicio: string; hora_fin: string; ocupado: boolean }[]
  }[]
}

export type MarketplaceReservationRequest = {
  servicio_id: string
  fecha_preferida: string
  hora_preferida: string
  descripcion: string
}

export type MarketplaceReservationResponse = {
  id: string
  servicio_id: string
  estado: 'PENDIENTE_PAGO' | 'ENVIADA'
  fecha_preferida: string
  hora_preferida: string
  descripcion: string
  monto_cotizado: string
  moneda: 'USD'
  nombre_servicio: string
  descripcion_servicio: string | null
  duracion_estimada_minutos: number
  modalidad: 'VIRTUAL' | 'PRESENCIAL'
  zona_horaria: string
  hold_expira_at: string | null
  created_at: string
}

export type MarketplacePaymentEventType = 'payment.succeeded' | 'payment.failed'

export type MarketplaceRescheduleProposalDto = {
  id: string
  fecha_inicio: string
  fecha_fin: string
  zona_horaria: string
  motivo: string
  estado: 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA' | 'RETIRADA'
  propuesta_por_mi: boolean
}

export type MarketplacePaymentStatusResponse = {
  solicitud_id: string
  solicitud_estado:
    | 'PENDIENTE_PAGO'
    | 'PAGADA'
    | 'ENVIADA'
    | 'ACEPTADA'
    | 'RECHAZADA'
    | 'CONTACTO_LIBERADO'
    | 'FINALIZADA'
    | 'CANCELADA'
    | 'CADUCADA'
  hold_expira_at: string
  hold_vigente: boolean
  simulacion_permitida: boolean
  pago: {
    id: string
    estado: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | 'REEMBOLSADO'
    monto: string
    moneda: 'USD'
    comision_porcentaje: string
    comision: string
    neto_profesional: string
    proveedor: 'SAFE_MOCK'
    fecha_intento: string
    fecha_confirmacion: string | null
    contacto_liberado_at: string | null
  } | null
}

export type MarketplaceRequestState = MarketplacePaymentStatusResponse['solicitud_estado']

export type MarketplaceCompanyRequestDto = {
  id: string
  estado: MarketplaceRequestState
  // Pueden faltar en solicitudes del flujo del colaborador o heredadas (PROD-17).
  fecha_preferida: string | null
  hora_preferida: string | null
  descripcion: string
  monto_cotizado: string | null
  moneda: 'USD'
  hold_expira_at: string | null
  respuesta_expira_at: string | null
  hold_vigente: boolean
    conflicto_horario: boolean
  created_at: string
  fecha_respuesta: string | null
  motivo_rechazo: string | null
  motivo_cancelacion: string | null
  contacto_liberado_at: string | null
  profesional: {
    id: string
    nombres: string
    apellidos: string
    profesion: string
    area_especializacion: string
    zona_horaria: string
  }
  servicio: { id: string | null; nombre: string | null }
  pago: {
    id: string
    estado: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | 'REEMBOLSADO'
    monto: string
    moneda: 'USD'
    proveedor: string
    fecha_intento: string
    fecha_confirmacion: string | null
    comision_porcentaje: string
    comision: string
    neto_profesional: string
  } | null
  cita: {
    id: string
    fecha_inicio: string
    fecha_fin: string
    modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
    zona_horaria: string
    estado: 'PROGRAMADA' | 'CONFIRMADA' | 'COMPLETADA' | 'CANCELADA'
    enlace_reunion: string | null
    ubicacion: string | null
    reprogramacion_pendiente: MarketplaceRescheduleProposalDto | null
  } | null
  contacto_profesional: { correo: string | null; telefono: string | null } | null
  resena: MarketplaceCompanyReviewDto | null
}

export type MarketplaceCompanyReviewDto = {
  id: string
  calificacion: number
  comentario: string | null
  estado: 'PUBLICADA' | 'OCULTA'
  created_at: string
}

export type MarketplaceCompanyRequestsResponse = {
  items: MarketplaceCompanyRequestDto[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export type MarketplaceCompanyRequestsQuery = {
  estado?: MarketplaceRequestState
  page?: number
  pageSize?: number
}

const profileRequests = createCompanyRequests<MarketplaceProfileResponse>()
const reviewRequests = createCompanyRequests<MarketplaceReviewsResponse>()
const availabilityRequests = createCompanyRequests<MarketplaceAvailabilityResponse>()
const companyRequests = createCompanyRequests<MarketplaceCompanyRequestsResponse>()
const requestDetails = createCompanyRequests<MarketplaceCompanyRequestDto>()

async function marketplaceWrite<T>(
  perform: () => Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  const companyId = getTabCompanyId()
  const result = await getCompanyOpenApiResponse<T>(perform)
  companyRequests.invalidate(companyId)
  requestDetails.invalidate(companyId)
  availabilityRequests.invalidate(companyId)
  return result
}

export type MarketplaceSearchQuery = {
  q?: string
  especialidadId?: string
  modalidad?: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  calificacionMinima?: number
  tarifaMaxima?: number
  orden: MarketplaceSort
  page: number
  pageSize: number
}

export function getMarketplaceProfessionals(
  query: MarketplaceSearchQuery,
): Promise<MarketplaceSearchResponse> {
  const search = query.q?.trim()
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/marketplace/professionals',
    { params: { query: {
      q: search || undefined,
      especialidad_id: query.especialidadId,
      modalidad: query.modalidad,
      calificacion_minima: query.calificacionMinima,
      tarifa_maxima: query.tarifaMaxima,
      orden: query.orden,
      page: query.page,
      page_size: query.pageSize,
    } } },
  ))
}

export function getMarketplaceProfessionalProfile(professionalId: string): Promise<MarketplaceProfileResponse> {
  return profileRequests.read(getTabCompanyId(),
    `/marketplace/professionals/${encodeURIComponent(professionalId)}`,
    () => getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/marketplace/professionals/{professional_id}', {
      params: { path: { professional_id: professionalId } },
    })),
  )
}

export function getMarketplaceProfessionalReviews(
  professionalId: string,
  query: {
    calificacion?: number
    orden: 'RECIENTES' | 'MEJOR_VALORADAS'
    page: number
    pageSize: number
  },
): Promise<MarketplaceReviewsResponse> {
  const params = new URLSearchParams()
  if (query.calificacion !== undefined) params.set('calificacion', String(query.calificacion))
  params.set('orden', query.orden)
  params.set('page', String(query.page))
  params.set('page_size', String(query.pageSize))
  return reviewRequests.read(getTabCompanyId(),
    `/marketplace/professionals/${encodeURIComponent(professionalId)}/reviews?${params.toString()}`,
    () => getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/marketplace/professionals/{professional_id}/reviews', {
      params: { path: { professional_id: professionalId }, query: {
        calificacion: query.calificacion,
        orden: query.orden,
        page: query.page,
        page_size: query.pageSize,
      } },
    })),
  )
}

export function getMarketplaceAvailability(
  professionalId: string,
  query: { serviceId: string; fechaDesde?: string; dias?: number },
): Promise<MarketplaceAvailabilityResponse> {
  const params = new URLSearchParams()
  params.set('service_id', query.serviceId)
  if (query.fechaDesde) params.set('fecha_desde', query.fechaDesde)
  if (query.dias !== undefined) params.set('dias', String(query.dias))
  return availabilityRequests.read(getTabCompanyId(),
    `/marketplace/professionals/${encodeURIComponent(professionalId)}/availability?${params.toString()}`,
    () => getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/marketplace/professionals/{professional_id}/availability', {
      params: { path: { professional_id: professionalId }, query: {
        service_id: query.serviceId,
        fecha_desde: query.fechaDesde,
        dias: query.dias,
      } },
    })),
  )
}

export async function createMarketplaceReservation(
  professionalId: string,
  payload: MarketplaceReservationRequest,
  idempotencyKey: string,
): Promise<MarketplaceReservationResponse> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/professionals/{professional_id}/requests',
    {
      params: {
        path: { professional_id: professionalId },
        header: { 'Idempotency-Key': idempotencyKey },
      },
      body: payload,
    },
  ))
}

export async function createMarketplaceCheckoutIntent(
  requestId: string,
  idempotencyKey: string,
): Promise<MarketplacePaymentStatusResponse> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/checkout-intents',
    {
      params: {
        path: { request_id: requestId },
        header: { 'Idempotency-Key': idempotencyKey },
      },
      body: {},
    },
  ))
}

export function getMarketplacePaymentStatus(
  requestId: string,
): Promise<MarketplacePaymentStatusResponse> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/marketplace/requests/{request_id}/payment-status',
    { params: { path: { request_id: requestId } } },
  ))
}

export function getMarketplaceRequests(
  query: MarketplaceCompanyRequestsQuery = {},
): Promise<MarketplaceCompanyRequestsResponse> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    page_size: String(query.pageSize ?? 10),
  })
  if (query.estado) params.set('estado', query.estado)
  return companyRequests.read(getTabCompanyId(), params.toString(), () => getCompanyOpenApiResponse(
    () => apiClient.GET('/api/v1/marketplace/requests', {
      params: { query: { page: query.page ?? 1, page_size: query.pageSize ?? 10, estado: query.estado } },
    }),
  ))
}

export function getMarketplaceRequest(requestId: string): Promise<MarketplaceCompanyRequestDto> {
  return requestDetails.read(getTabCompanyId(), requestId, () => getCompanyOpenApiResponse(
    () => apiClient.GET('/api/v1/marketplace/requests/{request_id}', {
      params: { path: { request_id: requestId } },
    }),
  ))
}

export async function cancelMarketplaceRequest(
  requestId: string,
  motivo: string,
): Promise<MarketplaceCompanyRequestDto> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/cancel',
    { params: { path: { request_id: requestId } }, body: { motivo } },
  ))
}

export async function proposeMarketplaceReschedule(
  requestId: string,
  payload: { fecha_local: string; motivo: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reschedule',
    { params: { path: { request_id: requestId } }, body: payload },
  ))
}

export async function respondMarketplaceReschedule(
  requestId: string,
  proposalId: string,
  payload: { aceptar: boolean; motivo?: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reschedule/{proposal_id}/respond',
    { params: { path: { request_id: requestId, proposal_id: proposalId } }, body: payload },
  ))
}

export async function withdrawMarketplaceReschedule(
  requestId: string,
  proposalId: string,
): Promise<MarketplaceRescheduleProposalDto> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reschedule/{proposal_id}/withdraw',
    { params: { path: { request_id: requestId, proposal_id: proposalId } } },
  ))
}

export async function createMarketplaceCompanyReview(
  requestId: string,
  payload: { calificacion: number; comentario?: string },
): Promise<MarketplaceCompanyReviewDto> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reviews',
    { params: { path: { request_id: requestId } }, body: payload },
  ))
}

export async function simulateMarketplacePaymentEvent(
  paymentId: string,
  type: MarketplacePaymentEventType,
): Promise<MarketplacePaymentStatusResponse> {
  return marketplaceWrite(() => apiClient.POST(
    '/api/v1/me/mock-marketplace-payments/{payment_id}/events',
    { params: { path: { payment_id: paymentId } }, body: { type } },
  ))
}
