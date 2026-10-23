import type { ServiceIconKey } from '@/portal/colaborador/iconos-servicio'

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

export type AdminManagementPage<T> = {
  items: T[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export type AdminManagedUser = {
  id: string
  role: 'EMPRESA' | 'COLABORADOR'
  nombres: string
  apellidos: string
  correo: string
  telefono: string | null
  pais: string | null
  ciudad: string | null
  correo_verificado: boolean
  mfa_habilitado: boolean
  estado: 'ACTIVO' | 'BLOQUEADO' | 'SUSPENDIDO' | 'INACTIVO'
  ultimo_acceso: string | null
  created_at: string
  no_company: boolean
}

export type AdminManagedCompany = {
  id: string
  usuario_id: string
  owner_nombres: string
  owner_apellidos: string
  owner_correo: string
  owner_estado: AdminManagedUser['estado']
  owner_correo_verificado: boolean
  owner_mfa_habilitado: boolean
  actividad_economica: string | null
  cluster: string | null
  estructura_societaria: string | null
  tipo_contribuyente: string | null
  ruc: string
  razon_social: string
  nombre_comercial: string
  correo_empresarial: string | null
  telefono_empresarial: string | null
  direccion: string | null
  ciudad: string | null
  provincia: string | null
  sitio_web: string | null
  fecha_constitucion: string | null
  giro_negocio: string | null
  tamano_empresa: string
  etapa_negocio: string
  numero_empleados: number | null
  lleva_contabilidad: boolean | null
  declara_impuestos: boolean | null
  estado: 'ACTIVA' | 'INCOMPLETA' | 'SUSPENDIDA' | 'INACTIVA'
  plan: string
  subscription_state: string
  renewal: string | null
  created_at: string
}

export type AdminManagedCollaborator = {
  id: string
  usuario_id: string
  nombres: string
  apellidos: string
  correo: string
  account_state: AdminManagedUser['estado']
  account_email_verified: boolean
  account_mfa_enabled: boolean
  area_especializacion: string
  profesion: string
  trabajo_actual: string | null
  modalidad_atencion: string
  pais_atencion: string | null
  ciudad_atencion: string | null
  anios_experiencia: number | null
  cv_visible: boolean
  estado_disponibilidad: string
  visible_marketplace: boolean
  estado: string
  approved_at: string
  created_at: string
  specialties: string[]
  active_appointments: number
}

export type AdminAuthorization = {
  permissions: string[]
  step_up_valid_until: string | null
}

export type AdminDashboardMetrics = {
  totals: {
    active_users: number
    registered_companies: number
    active_subscriptions: number
    validated_professionals: number
  }
  monthly: Array<{
    month: string
    registrations: number
    subscriptions: number
  }>
}

export type AdminPlanDto = {
  id: string
  codigo: string
  nombre: string
  descripcion: string
  precio_mensual: string
  moneda: string
  dias_prueba: number
  nivel_soporte: string
  renovacion_automatica_default: boolean
  orden_visualizacion: number
  activo: boolean
  disponible_venta: boolean
  updated_at: string
  users: number
  suscripciones_protegidas: number
  pagos_pendientes: number
  modules: string[]
  limits: Record<string, number>
}

export type AdminPlanWrite = Omit<
  AdminPlanDto,
  'id' | 'updated_at' | 'users' | 'suscripciones_protegidas' | 'pagos_pendientes'
>

export type AdminPlanModule = { codigo: string; nombre: string; descripcion: string | null }

export type AdminPlansCatalog = {
  items: AdminPlanDto[]
  modules: AdminPlanModule[]
}

export type AdminRolePermissions = {
  roles: Array<{ codigo: string; nombre: string; permissions: string[] }>
}

export type AdminNormativeRecord = Record<string, unknown> & { id: string }

export type AdminNormativeCatalog = {
  norms: AdminNormativeRecord[]
  obligations: AdminNormativeRecord[]
  rules: AdminNormativeRecord[]
  parameters: AdminNormativeRecord[]
  audits: Array<{
    id: string
    usuario_id: string | null
    tabla_afectada: string
    registro_id: string
    accion: string
    valores_anteriores: Record<string, unknown> | null
    valores_nuevos: Record<string, unknown> | null
    created_at: string
  }>
  formulas_require_expert_review: boolean
  current_date: string | null
}

export type AdminNormativeCollection = 'norms' | 'obligations' | 'rules' | 'parameters'

export type AdminFinancialRecord = Record<string, unknown> & { id: string }

export type AdminFinancialCatalog = {
  concepts: AdminFinancialRecord[]
  cluster_concepts: AdminFinancialRecord[]
  magnitudes: AdminFinancialRecord[]
  indicators: AdminFinancialRecord[]
  cluster_indicators: AdminFinancialRecord[]
  benchmarks: AdminFinancialRecord[]
  clusters: AdminFinancialRecord[]
  audits: AdminNormativeCatalog['audits']
  current_date: string | null
}

export type AdminFinancialCollection =
  | 'concepts'
  | 'cluster-concepts'
  | 'magnitudes'
  | 'indicators'
  | 'cluster-indicators'
  | 'benchmarks'

export type AdminSimulationRecord = Record<string, unknown> & { id: string }

export type AdminSimulationScenario = AdminSimulationRecord & {
  variables: AdminSimulationRecord[]
  resultados: AdminSimulationRecord[]
  estado_publicacion: 'PUBLICADO' | 'BORRADOR'
  publicable: boolean
}

export type AdminSimulationCatalog = {
  scenarios: AdminSimulationScenario[]
  audits: AdminNormativeCatalog['audits']
}

export type AdminTutorialState = 'BORRADOR' | 'PUBLICADO' | 'OCULTO'
export type AdminTutorialAudience = 'EMPRESA' | 'COLABORADOR' | 'TODOS'
export type AdminTutorialWrite = {
  modulo: string
  titulo: string
  descripcion: string
  categoria: string
  audiencia: AdminTutorialAudience
  url_video: string
  url_miniatura: string | null
  duracion_segundos: number | null
  estado: AdminTutorialState
  orden_visualizacion: number
}
export type AdminTutorialDto = AdminTutorialWrite & {
  id: string
  modulo_nombre: string | null
  created_at: string
  updated_at: string
  published_at: string | null
  created_by: string | null
  updated_by: string | null
}
export type AdminTutorialCatalog = {
  modules: Array<{ codigo: string; nombre: string; descripcion: string | null; activo: boolean }>
  tutorials: AdminTutorialDto[]
  audits: Array<{
    id: string
    usuario_id: string | null
    registro_id: string
    accion: 'INSERT' | 'UPDATE' | 'DELETE'
    valores_anteriores: Record<string, unknown> | null
    valores_nuevos: Record<string, unknown> | null
    created_at: string
  }>
}

export type AdminOperationalIncident = {
  id: string
  codigo: string
  codigo_error: string | null
  titulo: string
  descripcion: string
  modulo: string
  estado: 'ABIERTA' | 'REVISADA' | 'RESUELTA'
  created_at: string
  updated_at: string
  resolved_at: string | null
  log_id: string | null
}

export type AdminOperationalLog = {
  id: string
  usuario_id: string | null
  correo_usuario: string
  direccion_ip: string
  accion: string
  modulo: string
  created_at: string
}

export type AdminOperationalAudit = {
  id: string
  usuario_id: string | null
  tabla_afectada: string
  registro_id: string
  accion: 'INSERT' | 'UPDATE' | 'DELETE'
  valores_anteriores: Record<string, unknown> | null
  valores_nuevos: Record<string, unknown> | null
  created_at: string
}

export type AdminOperationsAuditPage = {
  incidents: AdminOperationalIncident[]
  logs: AdminOperationalLog[]
  audits: AdminOperationalAudit[]
  has_more: { incidents: boolean; logs: boolean; audits: boolean }
}

export type AdminSecurityAlert = {
  id: string
  tipo: 'AUTENTICACION'
  titulo: string
  descripcion: string
  gravedad: 'MEDIA' | 'ALTA'
  estado: 'ABIERTA'
  cuenta: 'No identificada'
  direccion_ip: string
  ubicacion: 'No disponible'
  created_at: string
  last_seen_at: string
  intentos: number
}

export type AdminSecurityAlertsResponse = {
  ventana_minutos: 10
  umbral_intentos: 3
  items: AdminSecurityAlert[]
}

export type AdminSimulationCollection = 'scenarios' | 'variables' | 'results'

export type AdminManagedUsersQuery = {
  page?: number
  pageSize?: number
  q?: string
  state?: AdminManagedUser['estado']
  withoutCompany?: boolean
}

export type AdminManagedCompaniesQuery = {
  page?: number
  pageSize?: number
  q?: string
  state?: AdminManagedCompany['estado']
}

export type AdminManagedCollaboratorsQuery = {
  page?: number
  pageSize?: number
  q?: string
  accountState?: AdminManagedUser['estado']
  profileState?: string
}

export type AdminApplicationState = 'PENDIENTE' | 'EN_REVISION' | 'APROBADA' | 'RECHAZADA'
export type AdminApplicationFile = {
  tipo: 'CV' | 'CREDENCIAL' | 'FOTO'
  nombre: string
  content_type: string
  size_bytes: number
  scan_status: string
  descarga: string
}
export type AdminApplicationListItem = {
  id: string
  nombres: string
  apellidos: string
  correo: string
  area_especializacion: string
  estado: AdminApplicationState
  created_at: string
  reviewed_at: string | null
  tiene_cv: boolean
  tiene_credencial: boolean
}
export type AdminApplicationsQuery = {
  page?: number
  pageSize?: number
  q?: string
  state?: AdminApplicationState
}
export type AdminApplicationsPage = AdminManagementPage<AdminApplicationListItem>
export type AdminApplicationDetail = Omit<AdminApplicationListItem, 'tiene_cv' | 'tiene_credencial'> & {
  telefono: string
  pais: string | null
  ciudad: string | null
  especialidad_principal: string | null
  trabajo_actual: string | null
  numero_licencia: string | null
  entidad_emisora: string | null
  como_llego_safe: string | null
  codigo_invitacion: string | null
  descripcion_profesional: string
  modalidad_atencion: string
  tarifa_referencial: string | number | null
  dias_disponibles: number[]
  hora_inicio_referencial: string | null
  hora_fin_referencial: string | null
  motivo_rechazo: string | null
  reviewed_by: string | null
  evidencia_revision: string | null
  acepta_terminos: boolean
  acepta_validacion: boolean
  archivos: AdminApplicationFile[]
}
export type AdminApplicationReviewInput = {
  estado: 'EN_REVISION' | 'APROBADA' | 'RECHAZADA'
  motivo_rechazo?: string
  evidencia_revision?: string
}
export type AdminApplicationReviewResult = {
  id: string
  estado: AdminApplicationState
  reviewed_at: string
  activation_email_sent: boolean
}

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

export type ProfessionalApplicationUploads = {
  cv: File
  credencial?: File | null
  foto?: File | null
}

export type ProfessionalApplicationResponse = {
  id: string
  estado: 'PENDIENTE'
  created_at: string
}

export type CollaboratorSpecialtyInput = {
  especialidad_id: string
  es_principal: boolean
  anios_experiencia: number | null
}

export type SpecialtyCatalogDto = {
  id: string
  codigo: string
  nombre: string
  categoria: string | null
}

export type CollaboratorSpecialtyDto = CollaboratorSpecialtyInput & {
  codigo: string
  nombre: string
  categoria: string | null
  activo_catalogo: boolean
}

export type CollaboratorScheduleDto = {
  id: string
  colaborador_id: string
  dia_semana: 1 | 2 | 3 | 4 | 5 | 6 | 7
  hora_inicio: string
  hora_fin: string
  modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS' | null
  activo: boolean
}

export type CollaboratorScheduleInput = {
  id?: string | null
  dia_semana: 1 | 2 | 3 | 4 | 5 | 6 | 7
  hora_inicio: string
  hora_fin: string
  modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS' | null
}

export type CollaboratorProfileDto = {
  id: string
  nombres: string
  apellidos: string
  correo: string
  telefono: string | null
  pais: string | null
  ciudad: string | null
  area_especializacion: string
  profesion: string
  trabajo_actual: string | null
  numero_licencia: string | null
  entidad_emisora: string | null
  credencial_presente: boolean
  disponibilidad_version: number
  horarios_disponibilidad: CollaboratorScheduleDto[]
  especialidades: CollaboratorSpecialtyDto[]
  catalogo_especialidades: SpecialtyCatalogDto[]
  descripcion_profesional: string
  modalidad_atencion: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  pais_atencion: string | null
  ciudad_atencion: string | null
  zona_horaria: string
  tarifa_referencial: string | null
  anios_experiencia: number | null
  cv_presente: boolean
  cv_visible: boolean
  estado_disponibilidad: 'DISPONIBLE' | 'NO_DISPONIBLE'
}

export type CollaboratorProfilePatch = Partial<{
  numero_licencia: string | null
  entidad_emisora: string | null
  especialidades: CollaboratorSpecialtyInput[]
  disponibilidad_version: number
  horarios_disponibilidad: CollaboratorScheduleInput[]
  nombres: string
  apellidos: string
  telefono: string | null
  pais: string | null
  ciudad: string | null
  area_especializacion: string
  profesion: string
  trabajo_actual: string | null
  descripcion_profesional: string
  modalidad_atencion: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  pais_atencion: string | null
  ciudad_atencion: string | null
  zona_horaria: string
  tarifa_referencial: string | null
  anios_experiencia: number | null
}>

export type PublicPlan = {
  codigo: string
  nombre: string
  descripcion: string | null
  precio_mensual: string
  moneda: string
  dias_prueba: number
  nivel_soporte: string | null
  destacado: boolean
  limits: Record<string, number>
  modules: string[]
}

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
  estado: 'PENDIENTE_PAGO'
  fecha_preferida: string
  hora_preferida: string
  descripcion: string
  monto_cotizado: string
  moneda: 'USD'
  hold_expira_at: string
  created_at: string
}

export type MarketplacePaymentEventType = 'payment.succeeded' | 'payment.failed'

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
  fecha_preferida: string
  hora_preferida: string
  descripcion: string
  monto_cotizado: string
  moneda: 'USD'
  hold_expira_at: string
  hold_vigente: boolean
  created_at: string
  fecha_respuesta: string | null
  motivo_rechazo: string | null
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
    estado: 'PROGRAMADA' | 'CONFIRMADA' | 'COMPLETADA' | 'CANCELADA'
    enlace_reunion: string | null
    ubicacion: string | null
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

const marketplaceReadRequests = new Map<string, Promise<unknown>>()

function marketplaceRead<T>(path: string): Promise<T> {
  const existing = marketplaceReadRequests.get(path)
  if (existing) return existing as Promise<T>
  const pending = request<T>(path).finally(() => marketplaceReadRequests.delete(path))
  marketplaceReadRequests.set(path, pending)
  return pending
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
  const params = new URLSearchParams()
  const search = query.q?.trim()
  if (search) params.set('q', search)
  if (query.especialidadId) params.set('especialidad_id', query.especialidadId)
  if (query.modalidad) params.set('modalidad', query.modalidad)
  if (query.calificacionMinima !== undefined) {
    params.set('calificacion_minima', String(query.calificacionMinima))
  }
  if (query.tarifaMaxima !== undefined) params.set('tarifa_maxima', String(query.tarifaMaxima))
  params.set('orden', query.orden)
  params.set('page', String(query.page))
  params.set('page_size', String(query.pageSize))
  return request<MarketplaceSearchResponse>(`/marketplace/professionals?${params.toString()}`)
}

export function getMarketplaceProfessionalProfile(professionalId: string): Promise<MarketplaceProfileResponse> {
  return marketplaceRead<MarketplaceProfileResponse>(
    `/marketplace/professionals/${encodeURIComponent(professionalId)}`,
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
  return marketplaceRead<MarketplaceReviewsResponse>(
    `/marketplace/professionals/${encodeURIComponent(professionalId)}/reviews?${params.toString()}`,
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
  return marketplaceRead<MarketplaceAvailabilityResponse>(
    `/marketplace/professionals/${encodeURIComponent(professionalId)}/availability?${params.toString()}`,
  )
}

export async function createMarketplaceReservation(
  professionalId: string,
  payload: MarketplaceReservationRequest,
  idempotencyKey: string,
): Promise<MarketplaceReservationResponse> {
  const csrfToken = await getCsrfToken()
  return request<MarketplaceReservationResponse>(
    `/marketplace/professionals/${encodeURIComponent(professionalId)}/requests`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    },
  )
}

export async function createMarketplaceCheckoutIntent(
  requestId: string,
  idempotencyKey: string,
): Promise<MarketplacePaymentStatusResponse> {
  const csrfToken = await getCsrfToken()
  return request<MarketplacePaymentStatusResponse>(
    `/marketplace/requests/${encodeURIComponent(requestId)}/checkout-intents`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({}),
    },
  )
}

export function getMarketplacePaymentStatus(
  requestId: string,
): Promise<MarketplacePaymentStatusResponse> {
  return request<MarketplacePaymentStatusResponse>(
    `/marketplace/requests/${encodeURIComponent(requestId)}/payment-status`,
  )
}

export function getMarketplaceRequests(
  query: MarketplaceCompanyRequestsQuery = {},
): Promise<MarketplaceCompanyRequestsResponse> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    page_size: String(query.pageSize ?? 10),
  })
  if (query.estado) params.set('estado', query.estado)
  return marketplaceRead<MarketplaceCompanyRequestsResponse>(
    `/marketplace/requests?${params.toString()}`,
  )
}

export function getMarketplaceRequest(
  requestId: string,
): Promise<MarketplaceCompanyRequestDto> {
  return marketplaceRead<MarketplaceCompanyRequestDto>(
    `/marketplace/requests/${encodeURIComponent(requestId)}`,
  )
}

export async function createMarketplaceCompanyReview(
  requestId: string,
  payload: { calificacion: number; comentario?: string },
): Promise<MarketplaceCompanyReviewDto> {
  const csrfToken = await getCsrfToken()
  return request<MarketplaceCompanyReviewDto>(
    `/marketplace/requests/${encodeURIComponent(requestId)}/reviews`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(payload),
    },
  )
}

export async function simulateMarketplacePaymentEvent(
  paymentId: string,
  type: MarketplacePaymentEventType,
): Promise<MarketplacePaymentStatusResponse> {
  const csrfToken = await getCsrfToken()
  return request<MarketplacePaymentStatusResponse>(
    `/me/mock-marketplace-payments/${encodeURIComponent(paymentId)}/events`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ type }),
    },
  )
}

export function getPublicPlans(): Promise<PublicPlan[]> {
  return request<PublicPlan[]>('/public/plans')
}

export type MySubscription = {
  estado: 'PRUEBA' | 'ACTIVA' | 'CANCELADA' | 'VENCIDA' | 'SUSPENDIDA' | 'PENDIENTE'
  fecha_inicio: string
  fecha_fin: string | null
  proxima_renovacion: string | null
  renovacion_automatica: boolean
  fecha_cancelacion: string | null
  plan: { codigo: PublicPlan['codigo']; nombre: string; precio_mensual: string; moneda: string; dias_prueba: number }
  proximo_plan: { codigo: PublicPlan['codigo']; nombre: string; precio_mensual: string; moneda: string } | null
  cambio_plan_efectivo_en: string | null
  has_entitlements: boolean
}

export function getMySubscription(): Promise<MySubscription> {
  return request<MySubscription>('/me/subscription')
}

async function subscriptionMutation<T>(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const csrfToken = await getCsrfToken()
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

export function setSubscriptionRenewal(enabled: boolean): Promise<MySubscription> {
  return subscriptionMutation('/me/subscription/renewal', 'PATCH', { enabled })
}

export function cancelCurrentSubscription(reason?: string): Promise<MySubscription> {
  return subscriptionMutation('/me/subscription/cancel', 'POST', { reason: reason?.trim() || null })
}

export function scheduleSubscriptionPlan(planCode: PublicPlan['codigo']): Promise<MySubscription> {
  return subscriptionMutation('/me/subscription/change-plan', 'POST', { plan_code: planCode })
}

export function cancelScheduledSubscriptionPlan(): Promise<MySubscription> {
  return subscriptionMutation('/me/subscription/change-plan', 'DELETE')
}

export type PaymentMethod = {
  id: string
  tipo: 'Tarjeta de crédito' | 'Tarjeta de débito'
  marca: 'Visa' | 'Mastercard' | 'Tarjeta'
  ultimosCuatro: string
  mesExpiracion: number
  anioExpiracion: number
  predeterminado: boolean
  estado: 'ACTIVO'
}

export type PaymentHistoryRecord = {
  id: string
  estado: 'APROBADO' | 'PENDIENTE' | 'RECHAZADO' | 'REEMBOLSADO'
  monto: string
  moneda: 'USD'
  referencia: string
  fecha_intento: string
  fecha_confirmacion: string | null
  plan_codigo: PublicPlan['codigo']
  plan_nombre: string
  proveedor: string
  factura: string | null
  mensaje: string | null
}

export function getMyPayments(): Promise<PaymentHistoryRecord[]> {
  return request<PaymentHistoryRecord[]>('/me/payments')
}

export type TutorialCatalogItem = {
  id: string
  titulo: string
  descripcion: string
  categoria: string
  url_video: string | null
  url_miniatura: string | null
  duracion_segundos: number | null
  orden_visualizacion: number
  published_at: string | null
  estado: 'PUBLICADO'
  audiencia: 'EMPRESA' | 'COLABORADOR' | 'TODOS'
  recurso_disponible: boolean
}

export type CompanyTutorial = TutorialCatalogItem & { audiencia: 'EMPRESA' }
export type CollaboratorTutorial = TutorialCatalogItem & { audiencia: 'COLABORADOR' | 'TODOS' }

export function getMyTutorials(): Promise<CompanyTutorial[]> {
  return request<CompanyTutorial[]>('/me/tutorials')
}

export function getMyCollaboratorTutorials(): Promise<CollaboratorTutorial[]> {
  return request<CollaboratorTutorial[]>('/collaborators/me/tutorials')
}

export type FinancialConceptInput = {
  id: string
  codigo: string
  nombre: string
  descripcion: string | null
  bloque: 'ACTIVO' | 'PASIVO' | 'PATRIMONIO' | 'INGRESO' | 'COSTO' | 'GASTO' | 'FLUJO_EFECTIVO' | 'COMPLEMENTARIO'
  tipo_dato: 'NUMERICO' | 'TEXTO' | 'PORCENTAJE' | 'ENTERO'
  unidad: string | null
  obligatorio: boolean
  regla_validacion: Record<string, string | number | boolean>
  orden_visualizacion: number
}

export type FinancialInputSchema = {
  empresa_id: string
  cluster: string | null
  conceptos: FinancialConceptInput[]
}

export function getMyFinancialInputSchema(): Promise<FinancialInputSchema> {
  return request<FinancialInputSchema>('/me/financial-input-schema')
}

export type FinancialDraftRecord = {
  id: string
  empresa_id: string
  periodo: string
  version: number
  estado: 'BORRADOR' | 'VIGENTE' | 'REEMPLAZADO'
  cluster: string
  utilidad_neta: string
  descuadre_balance: string
  balance_cuadrado: boolean
  observaciones: string | null
  valores: Record<string, string>
}

export type PersistedFinancialIndicator = {
  id: string
  registro_financiero_id: string
  codigo: string
  factor: 'LIQUIDEZ' | 'SOLVENCIA' | 'GESTION' | 'RENTABILIDAD'
  nombre: string
  unidad: 'RATIO' | 'PORCENTAJE' | 'VECES' | 'DIAS' | null
  valor: string | null
  semaforo: 'VERDE' | 'AMARILLO' | 'ROJO' | 'NO_DISPONIBLE' | null
  version_formula: string
  formula: string
  magnitudes: { codigo: string; version: string; expresion: string }[]
}

export type FinancialIndicatorComparison = {
  periodo_a: { id: string; periodo: string; version: number }
  periodo_b: { id: string; periodo: string; version: number }
  indicadores: {
    codigo: string
    factor: PersistedFinancialIndicator['factor']
    nombre: string
    unidad: PersistedFinancialIndicator['unidad']
    a: { valor: string | null; semaforo: PersistedFinancialIndicator['semaforo'] }
    b: { valor: string | null; semaforo: PersistedFinancialIndicator['semaforo'] }
    variacion: string | null
    variacion_porcentual: string | null
    benchmark: {
      id: string
      periodo_referencia: string
      fuente: string
      cantidad_muestra: number
      percentiles: string[]
      percentil_estimado: string | null
      posicion: 'POR_DEBAJO_P10' | 'DENTRO_P10_P90' | 'POR_ENCIMA_P90'
    } | null
  }[]
}

export type FinancialIndicatorHistoryRecord = {
  id: string
  periodo: string
  version: number
  estado: 'VIGENTE' | 'REEMPLAZADO'
  indicadores: {
    codigo: string
    valor: string | null
    semaforo: PersistedFinancialIndicator['semaforo']
  }[]
}

export type CompanyDashboard = {
  company_id: string
  financial: {
    has_data: boolean
    latest_period: string | null
    trend: { period: string; income: string; expenses: string; net_income: string }[]
  }
  kpis: {
    monthly_income: string | null
    income_change_percent: string | null
    working_capital: string | null
    next_obligation: CompanyDashboardObligation | null
  }
  indicators: {
    code: string
    name: string
    value: string | null
    unit: string | null
    semaphore: PersistedFinancialIndicator['semaforo']
    trend: 'up' | 'down' | null
  }[]
  obligations: {
    outstanding_count: number
    upcoming_count: number
    items: CompanyDashboardObligation[]
  }
}

export type CompanyDiagnostic = {
  company_id: string
  status: 'NO_FINANCIAL_DATA' | 'REGLAS_NO_VALIDADA'
  financial_record: { id: string; periodo: string; version: number } | null
  score: string | null
  coverage: { available_indicators: number; total_indicators: number; percentage: string | null }
  strengths: string[]
  risks: string[]
  recommendations: string[]
  professional_review_required: null
  professional_review_status: 'NOT_CONFIGURED'
  evidence: {
    id: string
    codigo: string
    factor: string
    nombre: string
    unidad: string | null
    valor: string | null
    semaforo: string | null
    formula_version: string
    formula: string
  }[]
  disclaimer: string
}

export type CompanyDashboardObligation = {
  id: string
  name: string
  period: string
  due_date: string
  estimated_amount: string | null
  status: 'PENDIENTE' | 'PROXIMA' | 'VENCIDA'
}

export function getCompanyDiagnostic(companyId: string): Promise<CompanyDiagnostic> {
  return request<CompanyDiagnostic>(`/companies/${companyId}/diagnostic`)
}

export type CompanyObligationItem = {
  id: string
  codigo: string
  nombre: string
  categoria: 'TRIBUTARIA' | 'LABORAL' | 'SOCIETARIA' | 'MUNICIPAL'
  periodicidad: 'MENSUAL' | 'BIMESTRAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL' | 'EVENTUAL'
  periodo: string
  fecha_limite: string
  base_calculo: string | null
  monto_estimado: string | null
  estado: 'PENDIENTE' | 'PROXIMA' | 'VENCIDA' | 'CUMPLIDA' | 'NO_APLICA'
  fecha_cumplimiento: string | null
  notas: string | null
  recordatorio_activo: boolean
  antelacion_dias: number | null
}

export type CompanyObligations = {
  empresa_id: string
  periodo_desde: string
  periodo_hasta: string
  items: CompanyObligationItem[]
}

export type ObligationGeneration = {
  created_count: number
  existing_count: number
  skipped: { codigo: string; reason: string }[]
}

export type ObligationCompletion = {
  id: string
  estado: 'CUMPLIDA'
  fecha_cumplimiento: string
  notas: string | null
  verificacion_externa: false
  mensaje: string
}

export type ReminderPreference = { id: string; activo: boolean; dias_anticipacion: number }
export type ApiNotification = {
  id: string
  tipo: string
  titulo: string
  mensaje: string
  prioridad: string
  leida: boolean
  enlace_destino: string | null
  created_at: string
}
export type NotificationList = { items: ApiNotification[] }
export type CollaboratorNotificationCategory =
  | 'NEW_REQUEST'
  | 'APPOINTMENT_REMINDER'
  | 'CANCELLATION_RESCHEDULE'
  | 'NEW_REVIEW'
  | 'PRODUCT_UPDATES'
export type CollaboratorNotificationFrequency = 'INMEDIATA' | 'DIARIA' | 'SEMANAL' | 'MENSUAL' | 'NINGUNA'
export type CollaboratorNotificationPreference = {
  categoria: CollaboratorNotificationCategory
  correo_activo: boolean
  frecuencia: CollaboratorNotificationFrequency
}
export type CollaboratorNotificationPreferences = { items: CollaboratorNotificationPreference[] }
export type CollaboratorNotificationRead = { id: string; leida: true; read_at: string }
export type ReminderProcessing = {
  created_count: number
  email_sent_count: number
  email_failed_count: number
}

export type CollaboratorDashboardMetric = {
  clave: 'SERVICIOS' | 'HORAS' | 'TIEMPO_RESPUESTA' | 'TASA_ACEPTACION'
  titulo: string
  unidad: string
  serie: { semana: number; valor: number }[]
  total_este_mes: number
  total_mes_anterior: number
  variacion: number | null
  menor_es_mejor: boolean
}

export type CollaboratorDashboard = {
  periodo_actual: string
  periodo_anterior: string
  solicitudes_pendientes: number
  citas_este_mes: number
  servicios_completados: number
  calificacion_promedio: number | null
  cantidad_resenas: number
  metricas: CollaboratorDashboardMetric[]
  solicitud_reciente: {
    empresa_nombre: string
    servicio_nombre: string | null
    fecha_preferida: string | null
    hora_preferida: string | null
    created_at: string
  } | null
}

export type SaveFinancialDraft = {
  periodo: string
  valores: Record<string, string>
  observaciones: string | null
}

let financialDraftListRequest: Promise<FinancialDraftRecord[]> | null = null
let financialRecordListRequest: Promise<FinancialDraftRecord[]> | null = null
const financialDraftRequests = new Map<string, Promise<FinancialDraftRecord>>()

export function getMyFinancialDrafts(): Promise<FinancialDraftRecord[]> {
  if (!financialDraftListRequest) {
    financialDraftListRequest = request<FinancialDraftRecord[]>('/me/financial-drafts')
      .finally(() => { financialDraftListRequest = null })
  }
  return financialDraftListRequest
}

export function getMyFinancialRecords(): Promise<FinancialDraftRecord[]> {
  if (!financialRecordListRequest) {
    financialRecordListRequest = request<FinancialDraftRecord[]>('/me/financial-records')
      .finally(() => { financialRecordListRequest = null })
  }
  return financialRecordListRequest
}

export function getCompanyFinancialDraft(companyId: string, draftId: string): Promise<FinancialDraftRecord> {
  const key = `draft:${companyId}:${draftId}`
  const existing = financialDraftRequests.get(key)
  if (existing) return existing
  const pending = request<FinancialDraftRecord>(
    `/companies/${encodeURIComponent(companyId)}/financial-drafts/${encodeURIComponent(draftId)}`,
  ).finally(() => { financialDraftRequests.delete(key) })
  financialDraftRequests.set(key, pending)
  return pending
}

export function getCompanyFinancialRecord(companyId: string, recordId: string): Promise<FinancialDraftRecord> {
  const key = `record:${companyId}:${recordId}`
  const existing = financialDraftRequests.get(key)
  if (existing) return existing
  const pending = request<FinancialDraftRecord>(
    `/companies/${encodeURIComponent(companyId)}/financial-records/${encodeURIComponent(recordId)}`,
  ).finally(() => { financialDraftRequests.delete(key) })
  financialDraftRequests.set(key, pending)
  return pending
}

const financialIndicatorRequests = new Map<string, Promise<PersistedFinancialIndicator[]>>()
const financialComparisonRequests = new Map<string, Promise<FinancialIndicatorComparison>>()
const financialHistoryRequests = new Map<string, Promise<FinancialIndicatorHistoryRecord[]>>()
const companyDashboardRequests = new Map<string, Promise<CompanyDashboard>>()

export function getCompanyDashboard(companyId: string): Promise<CompanyDashboard> {
  const existing = companyDashboardRequests.get(companyId)
  if (existing) return existing
  const pending = request<CompanyDashboard>(
    `/companies/${encodeURIComponent(companyId)}/dashboard`,
  ).finally(() => { companyDashboardRequests.delete(companyId) })
  companyDashboardRequests.set(companyId, pending)
  return pending
}

export function getCompanyFinancialIndicators(
  companyId: string,
  recordId: string,
): Promise<PersistedFinancialIndicator[]> {
  const key = `${companyId}:${recordId}`
  const existing = financialIndicatorRequests.get(key)
  if (existing) return existing
  const pending = request<PersistedFinancialIndicator[]>(
    `/companies/${encodeURIComponent(companyId)}/financial-records/${encodeURIComponent(recordId)}/indicators`,
  ).finally(() => { financialIndicatorRequests.delete(key) })
  financialIndicatorRequests.set(key, pending)
  return pending
}

export function getCompanyFinancialRecordComparison(
  companyId: string,
  recordAId: string,
  recordBId: string,
): Promise<FinancialIndicatorComparison> {
  const key = `${companyId}:${recordAId}:${recordBId}`
  const existing = financialComparisonRequests.get(key)
  if (existing) return existing
  const query = new URLSearchParams({ record_a_id: recordAId, record_b_id: recordBId })
  const pending = request<FinancialIndicatorComparison>(
    `/companies/${encodeURIComponent(companyId)}/financial-record-comparison?${query.toString()}`,
  ).finally(() => { financialComparisonRequests.delete(key) })
  financialComparisonRequests.set(key, pending)
  return pending
}

export function getCompanyFinancialIndicatorHistory(
  companyId: string,
  limit = 12,
): Promise<FinancialIndicatorHistoryRecord[]> {
  const key = `${companyId}:${limit}`
  const existing = financialHistoryRequests.get(key)
  if (existing) return existing
  const pending = request<FinancialIndicatorHistoryRecord[]>(
    `/companies/${encodeURIComponent(companyId)}/financial-indicator-history?limit=${limit}`,
  ).finally(() => { financialHistoryRequests.delete(key) })
  financialHistoryRequests.set(key, pending)
  return pending
}

export async function saveCompanyFinancialDraft(
  companyId: string,
  payload: SaveFinancialDraft,
): Promise<FinancialDraftRecord> {
  const csrfToken = await getCsrfToken()
  return request<FinancialDraftRecord>(`/companies/${encodeURIComponent(companyId)}/financial-drafts`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(payload),
  })
}

export async function confirmCompanyFinancialRecord(
  companyId: string,
  draftId: string,
): Promise<FinancialDraftRecord> {
  const csrfToken = await getCsrfToken()
  return request<FinancialDraftRecord>(
    `/companies/${encodeURIComponent(companyId)}/financial-drafts/${encodeURIComponent(draftId)}/confirm`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    },
  )
}

export async function createCheckoutIntent(
  planCode: PublicPlan['codigo'],
  idempotencyKey: string,
): Promise<PaymentHistoryRecord> {
  const csrfToken = await getCsrfToken()
  return request<PaymentHistoryRecord>('/me/subscription/checkout-intents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ plan_code: planCode }),
  })
}

type PaymentMethodRecord = {
  id: string
  tipo: PaymentMethod['tipo']
  marca: PaymentMethod['marca']
  ultimos_cuatro: string
  mes_expiracion: number
  anio_expiracion: number
  predeterminado: boolean
  estado: 'ACTIVO'
}

function mapPaymentMethods(records: PaymentMethodRecord[]): PaymentMethod[] {
  return records.map((method) => ({
    id: method.id,
    tipo: method.tipo,
    marca: method.marca,
    ultimosCuatro: method.ultimos_cuatro,
    mesExpiracion: method.mes_expiracion,
    anioExpiracion: method.anio_expiracion,
    predeterminado: method.predeterminado,
    estado: method.estado,
  }))
}

let paymentMethodsRequest: Promise<PaymentMethod[]> | null = null

export function getPaymentMethods(): Promise<PaymentMethod[]> {
  if (!paymentMethodsRequest) {
    paymentMethodsRequest = request<PaymentMethodRecord[]>('/me/payment-methods')
      .then(mapPaymentMethods)
      .finally(() => { paymentMethodsRequest = null })
  }
  return paymentMethodsRequest
}

async function paymentMethodMutation(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<PaymentMethod[]> {
  const csrfToken = await getCsrfToken()
  const records = await request<PaymentMethodRecord[]>(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return mapPaymentMethods(records)
}

export function createPaymentMethod(card: {
  pan: string
  cvc: string
  month: number
  year: number
}): Promise<PaymentMethod[]> {
  return paymentMethodMutation('/me/payment-methods', 'POST', {
    pan: card.pan.replace(/\s+/g, ''),
    cvc: card.cvc,
    mes_expiracion: card.month,
    anio_expiracion: card.year,
    tipo: 'Tarjeta de crédito',
  })
}

export function setDefaultPaymentMethod(id: string): Promise<PaymentMethod[]> {
  return paymentMethodMutation(`/me/payment-methods/${encodeURIComponent(id)}/default`, 'PATCH')
}

export function updatePaymentMethodExpiration(
  id: string,
  month: number,
  year: number,
): Promise<PaymentMethod[]> {
  return paymentMethodMutation(`/me/payment-methods/${encodeURIComponent(id)}/expiration`, 'PATCH', {
    mes_expiracion: month,
    anio_expiracion: year,
  })
}

export function deletePaymentMethod(id: string): Promise<PaymentMethod[]> {
  return paymentMethodMutation(`/me/payment-methods/${encodeURIComponent(id)}`, 'DELETE')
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
export type AccountResponse = {
  user_id: string
  nombres: string
  apellidos: string
  email: string
  email_verified: boolean
  telefono: string
  pais: string
  ciudad: string
  mfa_enabled: boolean
}
export type AccountPatch = Partial<Pick<AccountResponse, 'nombres' | 'apellidos' | 'email' | 'telefono' | 'pais' | 'ciudad'>> & {
  password?: string
}
export type UserPreferences = {
  notificaciones_internas: boolean
  notificaciones_correo: boolean
  recordatorios_tributarios: boolean
  notificaciones_contacto: boolean
  notificaciones_suscripcion: boolean
  frecuencia_resumen: 'NINGUNA' | 'SEMANAL' | 'MENSUAL'
  modo_guiado: boolean
}
export type PreferencePatch = Partial<UserPreferences>
export type MfaSetupResponse = { secret: string; otpauth_uri: string }
export type CompanyOnboardingCatalogs = {
  tipos_persona: { codigo: string; nombre: string }[]
  regimenes_tributarios: { codigo: string; nombre: string }[]
  actividades_economicas: {
    id: string
    codigo: string
    nombre: string
    sector: string | null
    categoria: string | null
  }[]
  estructuras_societarias: { id: string; codigo: string; nombre: string; tipo_persona: string }[]
  tipos_contribuyente: {
    id: string
    codigo: string
    nombre: string
    tipo_persona: string
    regimen_tributario: string
  }[]
  provincias: string[]
  opciones_booleanas: { valor: boolean; nombre: string }[]
}
export type RucFormatValidation = {
  is_valid: boolean
  normalized_ruc: string
  validation_level: 'FORMATO'
  code: string | null
  message: string
}

export type CompanyRegistrationRequest = {
  ruc: string
  razon_social: string
  nombre_comercial: string
  tipo_persona: 'NATURAL' | 'JURIDICA'
  estructura_societaria_id: string
  regimen_tributario: string
  actividad_economica_id: string
  fecha_constitucion: string | null
  numero_empleados: number | null
  lleva_contabilidad: boolean
  agente_retencion: boolean
  correo_empresarial: string
  telefono_empresarial: string
  sitio_web: string | null
  representante: { nombre: string; cedula: string }
  provincia: string
  ciudad: string
  direccion: string
}

export type CompanyRegistrationResponse = {
  id: string
  ruc: string
  razon_social: string
  nombre_comercial: string
  estado: string
  tamano_empresa: 'MICRO' | 'PEQUENA' | 'MEDIANA' | 'GRANDE'
  etapa_negocio: string
  created_at: string
  representante: { nombre: string }
  active_company_id: string
}

export type OwnedCompanyRecord = {
  id: string
  ruc: string
  razon_social: string
  nombre_comercial: string
  tipo_persona: 'NATURAL' | 'JURIDICA'
  estructura_societaria: string
  estructura_societaria_id: string
  estado: string
  is_active: boolean
  regimen_tributario: 'GENERAL' | 'RIMPE_EMPRENDEDOR' | 'RIMPE_NEGOCIO_POPULAR'
  actividad_economica_codigo: string
  actividad_economica_id: string
  actividad_economica_nombre: string
  fecha_constitucion: string
  numero_empleados: number
  tamano_empresa: 'MICRO' | 'PEQUENA' | 'MEDIANA' | 'GRANDE'
  etapa_negocio: string
  lleva_contabilidad: boolean
  agente_retencion: boolean
  correo_empresarial: string | null
  telefono_empresarial: string | null
  sitio_web: string | null
  representante: { nombre: string; cedula: string }
  provincia: string | null
  ciudad: string | null
  direccion: string | null
  created_at: string
}

export type CompanyDemoMarker = {
  mode: 'TOUR'
  is_demo: true
  read_only: true
  dataset: string
  notice: string
}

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

export type CompanyExportKind = 'financial' | 'diagnostic' | 'simulation'

export async function getCompanyExport(companyId: string, kind: CompanyExportKind): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(
      `${API_BASE_URL}/companies/${encodeURIComponent(companyId)}/exports/${kind}`,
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

export async function submitProfessionalApplication(
  payload: ProfessionalApplicationInput,
  uploads: ProfessionalApplicationUploads,
): Promise<ProfessionalApplicationResponse> {
  const csrfToken = await getCsrfToken()
  const form = new FormData()
  const optionalFields = [
    'pais',
    'ciudad',
    'especialidad_principal',
    'trabajo_actual',
    'numero_licencia',
    'entidad_emisora',
    'como_llego_safe',
    'tarifa_referencial',
    'hora_inicio_referencial',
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

  return request<ProfessionalApplicationResponse>('/professional-applications', {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: form,
  })
}

export function getCompanyOnboardingCatalogs(): Promise<CompanyOnboardingCatalogs> {
  return request<CompanyOnboardingCatalogs>('/catalogs/company-onboarding')
}

export async function validateCompanyRuc(ruc: string): Promise<RucFormatValidation> {
  const csrfToken = await getCsrfToken()
  return request<RucFormatValidation>('/catalogs/company-onboarding/validate-ruc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ ruc }),
  })
}

export async function registerCompany(
  payload: CompanyRegistrationRequest,
): Promise<CompanyRegistrationResponse> {
  const csrfToken = await getCsrfToken()
  return request<CompanyRegistrationResponse>('/companies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(payload),
  })
}

export function getOwnedCompanies(): Promise<OwnedCompanyRecord[]> {
  return request<OwnedCompanyRecord[]>('/companies')
}

export function getCompanyDemoMarker(): Promise<CompanyDemoMarker> {
  return request<CompanyDemoMarker>('/tour/company-demo')
}

async function companyMutation<T>(path: string, method: 'POST' | 'PATCH', payload?: unknown): Promise<T> {
  const csrfToken = await getCsrfToken()
  return request<T>(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  })
}

export function activateOwnedCompany(id: string): Promise<{ active_company_id: string }> {
  return companyMutation(`/companies/${encodeURIComponent(id)}/activate`, 'POST')
}

export function updateOwnedCompany<T>(id: string, payload: unknown): Promise<T> {
  return companyMutation(`/companies/${encodeURIComponent(id)}`, 'PATCH', payload)
}

export function getCompanyObligations(
  companyId: string,
  periodoDesde: string,
  periodoHasta: string,
  asOf: string,
): Promise<CompanyObligations> {
  const query = new URLSearchParams({
    periodo_desde: periodoDesde,
    periodo_hasta: periodoHasta,
    as_of: asOf,
  })
  return request<CompanyObligations>(
    `/companies/${encodeURIComponent(companyId)}/obligations?${query.toString()}`,
  )
}

export async function updateCompanyObligationReminder(
  companyId: string,
  obligationId: string,
  activo: boolean,
  diasAnticipacion = 7,
): Promise<ReminderPreference> {
  const csrfToken = await getCsrfToken()
  return request<ReminderPreference>(`/companies/${companyId}/obligations/${obligationId}/reminder`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ activo, dias_anticipacion: diasAnticipacion }),
  })
}

export function getNotifications(): Promise<NotificationList> {
  return request<NotificationList>('/notifications')
}

export async function markNotificationRead(id: string): Promise<{ id: string; leida: true; read_at: string }> {
  const csrfToken = await getCsrfToken()
  return request(`/notifications/${id}/read`, {
    method: 'PATCH',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
  })
}

export function getCollaboratorNotificationPreferences(): Promise<CollaboratorNotificationPreferences> {
  return request<CollaboratorNotificationPreferences>('/collaborators/me/notification-preferences')
}

export async function updateCollaboratorNotificationPreference(
  category: CollaboratorNotificationCategory,
  patch: Partial<Pick<CollaboratorNotificationPreference, 'correo_activo' | 'frecuencia'>>,
): Promise<CollaboratorNotificationPreference> {
  const csrfToken = await getCsrfToken()
  return request<CollaboratorNotificationPreference>(
    `/collaborators/me/notification-preferences/${encodeURIComponent(category)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(patch),
    },
  )
}

export function getCollaboratorNotifications(): Promise<NotificationList> {
  return request<NotificationList>('/collaborators/me/notifications')
}

export async function markCollaboratorNotificationRead(id: string): Promise<CollaboratorNotificationRead> {
  const csrfToken = await getCsrfToken()
  return request<CollaboratorNotificationRead>(
    `/collaborators/me/notifications/${encodeURIComponent(id)}/read`,
    {
      method: 'PATCH',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    },
  )
}

function localDateIso(value: Date): string {
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${value.getFullYear()}-${month}-${day}`
}

export async function processTaxReminders(asOf = localDateIso(new Date())): Promise<ReminderProcessing> {
  const csrfToken = await getCsrfToken()
  return request<ReminderProcessing>(`/notifications/reminders/process?as_of=${encodeURIComponent(asOf)}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
  })
}

export function generateCompanyObligations(
  companyId: string,
  periodoDesde: string,
  periodoHasta: string,
): Promise<ObligationGeneration> {
  return companyMutation(
    `/companies/${encodeURIComponent(companyId)}/obligations/generate`,
    'POST',
    { periodo_desde: periodoDesde, periodo_hasta: periodoHasta },
  )
}

export function completeCompanyObligation(
  companyId: string,
  obligationId: string,
  notas?: string,
): Promise<ObligationCompletion> {
  return companyMutation(
    `/companies/${encodeURIComponent(companyId)}/obligations/${encodeURIComponent(obligationId)}/complete`,
    'PATCH',
    { notas: notas ?? null },
  )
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

export function getMyCollaboratorProfile(): Promise<CollaboratorProfileDto> {
  return request<CollaboratorProfileDto>('/collaborators/me/profile')
}

export function getMyCollaboratorDashboard(): Promise<CollaboratorDashboard> {
  return request<CollaboratorDashboard>('/collaborators/me/dashboard')
}

export async function updateMyCollaboratorProfile(
  payload: CollaboratorProfilePatch,
): Promise<CollaboratorProfileDto> {
  const csrfToken = await getCsrfToken()
  return request<CollaboratorProfileDto>('/collaborators/me/profile', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(payload),
  })
}

export type CollaboratorServiceDto = {
  id: string
  colaborador_id: string
  nombre: string
  descripcion: string | null
  duracion_estimada_minutos: number | null
  tarifa_referencial: string
  moneda: 'USD'
  modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
  icon_key: ServiceIconKey
  activo: boolean
}

export type CollaboratorServiceInput = {
  nombre: string
  descripcion: string | null
  duracion_estimada_minutos: number
  tarifa_referencial: string
  modalidad: 'VIRTUAL' | 'PRESENCIAL'
  icon_key: ServiceIconKey
}

export type CollaboratorServicesPage = {
  items: CollaboratorServiceDto[]
  total: number
  page: number
  page_size: number
}

export type CollaboratorRequestStateDto =
  | 'ENVIADA'
  | 'ACEPTADA'
  | 'RECHAZADA'
  | 'CONTACTO_LIBERADO'
  | 'FINALIZADA'

export type CollaboratorRequestDto = {
  id: string
  estado: CollaboratorRequestStateDto
  fecha_preferida: string
  hora_preferida: string
  descripcion: string
  monto_cotizado: string
  moneda: 'USD'
  created_at: string
  fecha_respuesta: string | null
  motivo_rechazo: string | null
  contacto_liberado_at: string | null
  empresa: {
    nombre: string
    contacto: { correo: string | null; telefono: string | null } | null
  }
  servicio: {
    id: string | null
    nombre: string | null
    descripcion: string | null
    duracion_estimada_minutos: number | null
    modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS' | null
  }
  cita: {
    id: string
    fecha_inicio: string
    fecha_fin: string
    modalidad: 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'
    estado: 'PROGRAMADA' | 'CONFIRMADA' | 'COMPLETADA' | 'CANCELADA'
    enlace_reunion: string | null
    ubicacion: string | null
  } | null
}

export type CollaboratorRequestsPage = {
  items: CollaboratorRequestDto[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export function getMyCollaboratorRequests(page = 1): Promise<CollaboratorRequestsPage> {
  return request<CollaboratorRequestsPage>(`/collaborators/me/requests?page=${page}&page_size=50`)
}

export function getMyCollaboratorRequest(id: string): Promise<CollaboratorRequestDto> {
  return request<CollaboratorRequestDto>(`/collaborators/me/requests/${encodeURIComponent(id)}`)
}

export async function acceptMyCollaboratorRequest(id: string): Promise<CollaboratorRequestDto> {
  const csrf = await getCsrfToken()
  return request<CollaboratorRequestDto>(`/collaborators/me/requests/${encodeURIComponent(id)}/accept`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrf },
  })
}

export async function rejectMyCollaboratorRequest(
  id: string, motivo: string,
): Promise<CollaboratorRequestDto> {
  const csrf = await getCsrfToken()
  return request<CollaboratorRequestDto>(`/collaborators/me/requests/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ motivo }),
  })
}

export function getMyCollaboratorServices(page = 1, activeOnly = false): Promise<CollaboratorServicesPage> {
  return request<CollaboratorServicesPage>(`/collaborators/me/services?page=${page}&page_size=100&active_only=${activeOnly}`)
}

export async function createMyCollaboratorService(
  payload: CollaboratorServiceInput, idempotencyKey: string,
): Promise<CollaboratorServiceDto> {
  const csrf = await getCsrfToken()
  return request<CollaboratorServiceDto>('/collaborators/me/services', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload),
  })
}

export async function updateMyCollaboratorService(
  id: string, payload: Partial<CollaboratorServiceInput & { activo: boolean }>,
): Promise<CollaboratorServiceDto> {
  const csrf = await getCsrfToken()
  return request<CollaboratorServiceDto>(`/collaborators/me/services/${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify(payload),
  })
}

function adminManagementQuery(
  input: { page?: number; pageSize?: number; q?: string },
): URLSearchParams {
  const query = new URLSearchParams({
    page: String(input.page ?? 1),
    page_size: String(input.pageSize ?? 10),
  })
  const search = input.q?.trim()
  if (search) query.set('q', search)
  return query
}

export function getAdminManagedUsers(
  input: AdminManagedUsersQuery = {},
): Promise<AdminManagementPage<AdminManagedUser>> {
  const query = adminManagementQuery(input)
  if (input.state) query.set('estado', input.state)
  if (input.withoutCompany) query.set('sin_empresa', 'true')
  return request(`/admin/management/users?${query.toString()}`)
}

export function getAdminDashboardMetrics(): Promise<AdminDashboardMetrics> {
  return request('/admin/dashboard-metrics')
}

export function getAdminManagedCompanies(
  input: AdminManagedCompaniesQuery = {},
): Promise<AdminManagementPage<AdminManagedCompany>> {
  const query = adminManagementQuery(input)
  if (input.state) query.set('estado', input.state)
  return request(`/admin/management/companies?${query.toString()}`)
}

export function getAdminManagedCollaborators(
  input: AdminManagedCollaboratorsQuery = {},
): Promise<AdminManagementPage<AdminManagedCollaborator>> {
  const query = adminManagementQuery(input)
  if (input.accountState) query.set('estado_cuenta', input.accountState)
  if (input.profileState) query.set('estado_perfil', input.profileState)
  return request(`/admin/management/collaborators?${query.toString()}`)
}

export function getAdminApplications(
  input: AdminApplicationsQuery = {},
): Promise<AdminApplicationsPage> {
  const query = adminManagementQuery(input)
  if (input.state) query.set('estado', input.state)
  return request(`/admin/applications?${query.toString()}`)
}

export function getAdminApplication(id: string): Promise<AdminApplicationDetail> {
  return request(`/admin/applications/${encodeURIComponent(id)}`)
}

export async function reviewAdminApplication(
  id: string,
  input: AdminApplicationReviewInput,
): Promise<AdminApplicationReviewResult> {
  const csrfToken = await getCsrfToken()
  return request(`/admin/applications/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function stepUpAdminAuthorization(code: string): Promise<AdminAuthorization> {
  const csrfToken = await getCsrfToken()
  return request<AdminAuthorization>('/admin/step-up', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ code }),
  })
}

export async function updateAdminManagedUserState(
  userId: string,
  state: 'ACTIVO' | 'SUSPENDIDO',
): Promise<{ id: string; estado: 'ACTIVO' | 'SUSPENDIDO' }> {
  const csrfToken = await getCsrfToken()
  return request(`/admin/management/users/${encodeURIComponent(userId)}/state`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ estado: state }),
  })
}

export function getAdminPlans(): Promise<AdminPlansCatalog> {
  return request<AdminPlansCatalog>('/admin/plans')
}

export function getAdminRolePermissions(): Promise<AdminRolePermissions> {
  return request<AdminRolePermissions>('/admin/roles/permissions')
}

export function getAdminNormativeCatalog(): Promise<AdminNormativeCatalog> {
  return request<AdminNormativeCatalog>('/admin/normative-catalog')
}

export function getAdminFinancialCatalog(): Promise<AdminFinancialCatalog> {
  return request<AdminFinancialCatalog>('/admin/financial-catalog')
}

export function getAdminSimulationCatalog(): Promise<AdminSimulationCatalog> {
  return request<AdminSimulationCatalog>('/admin/simulation-catalog')
}

export function getAdminTutorialCatalog(): Promise<AdminTutorialCatalog> {
  return request<AdminTutorialCatalog>('/admin/tutorials')
}

export function getAdminOperationsAudit(offset = 0): Promise<AdminOperationsAuditPage> {
  const query = new URLSearchParams({ offset: String(offset) })
  return request<AdminOperationsAuditPage>(`/admin/operations-audit?${query.toString()}`)
}

export async function resolveAdminIncident(id: string): Promise<AdminOperationalIncident> {
  const csrfToken = await getCsrfToken()
  return request<AdminOperationalIncident>(
    `/admin/operations-audit/incidents/${encodeURIComponent(id)}/resolve`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    },
  )
}

export function getAdminSecurityAlerts(): Promise<AdminSecurityAlertsResponse> {
  return request<AdminSecurityAlertsResponse>('/admin/security-alerts')
}

export async function createAdminTutorial(input: AdminTutorialWrite): Promise<AdminTutorialDto> {
  const csrfToken = await getCsrfToken()
  return request<AdminTutorialDto>('/admin/tutorials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function updateAdminTutorial(
  id: string,
  input: AdminTutorialWrite,
): Promise<AdminTutorialDto> {
  const csrfToken = await getCsrfToken()
  return request<AdminTutorialDto>(`/admin/tutorials/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function deleteAdminTutorial(id: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<null>(`/admin/tutorials/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
  })
}

export async function createAdminSimulationRecord(
  collection: AdminSimulationCollection,
  input: Record<string, unknown>,
): Promise<AdminSimulationRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminSimulationRecord>(`/admin/simulation-catalog/${collection}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function updateAdminSimulationRecord(
  collection: AdminSimulationCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminSimulationRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminSimulationRecord>(
    `/admin/simulation-catalog/${collection}/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    },
  )
}

export async function createAdminFinancialRecord(
  collection: AdminFinancialCollection,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminFinancialRecord>(`/admin/financial-catalog/${collection}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function updateAdminFinancialRecord(
  collection: AdminFinancialCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminFinancialRecord>(
    `/admin/financial-catalog/${collection}/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    },
  )
}

export async function createAdminNormativeRecord(
  collection: AdminNormativeCollection,
  input: Record<string, unknown>,
): Promise<AdminNormativeRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminNormativeRecord>(`/admin/normative-catalog/${collection}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function updateAdminNormativeRecord(
  collection: AdminNormativeCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminNormativeRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminNormativeRecord>(
    `/admin/normative-catalog/${collection}/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    },
  )
}

export async function createAdminPlan(input: AdminPlanWrite): Promise<AdminPlanDto> {
  const csrfToken = await getCsrfToken()
  return request<AdminPlanDto>('/admin/plans', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function updateAdminPlan(
  id: string,
  input: AdminPlanWrite,
): Promise<AdminPlanDto> {
  const csrfToken = await getCsrfToken()
  return request<AdminPlanDto>(`/admin/plans/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
}

export async function deleteAdminPlan(id: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<null>(`/admin/plans/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
  })
}

async function getCsrfToken(): Promise<string> {
  const response = await request<{ csrf_token: string }>('/security/csrf-token')
  return response.csrf_token
}

export async function loginAccount(
  correo: string,
  password: string,
  recordarme: boolean,
  mfaCode?: string,
): Promise<LoginResponse> {
  const csrfToken = await getCsrfToken()
  return request<LoginResponse>('/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ correo, password, recordarme, mfa_code: mfaCode }),
  })
}

export async function logoutAccount(): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/auth/logout', {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
  })
}

export function getAccount(): Promise<AccountResponse> {
  return request<AccountResponse>('/account')
}

export async function updateAccount(payload: AccountPatch): Promise<AccountResponse> {
  const csrfToken = await getCsrfToken()
  const { email, ...editable } = payload
  return request<AccountResponse>('/account', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ ...editable, ...(email === undefined ? {} : { correo: email }) }),
  })
}

export function getAccountPreferences(): Promise<UserPreferences> {
  return request<UserPreferences>('/account/preferences')
}

export async function updateAccountPreferences(payload: PreferencePatch): Promise<UserPreferences> {
  const csrfToken = await getCsrfToken()
  return request<UserPreferences>('/account/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(payload),
  })
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/account/password/change', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  })
}

export async function requestPasswordReset(correo: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/auth/password/forgot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ correo }),
  })
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/auth/password/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ token, password }),
  })
}

export async function activateCollaboratorAccount(token: string, password: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/auth/activate-collaborator', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ token, password }),
  })
}

export async function setupMfa(password: string): Promise<MfaSetupResponse> {
  const csrfToken = await getCsrfToken()
  return request<MfaSetupResponse>('/account/mfa/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ password }),
  })
}

export async function enableMfa(code: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/account/mfa/enable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ code }),
  })
}

export async function disableMfa(code: string, password: string): Promise<void> {
  const csrfToken = await getCsrfToken()
  await request<void>('/account/mfa', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ code, password }),
  })
}
