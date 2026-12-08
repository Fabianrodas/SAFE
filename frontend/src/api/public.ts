import type { ServiceIconKey } from '@/portal/colaborador/iconos-servicio'
import { apiClient, ApiRequestError, getTabCompanyId } from './client'
import type { components, paths } from './generated/schema'
export { ApiRequestError } from './client'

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

export type AdminManagedCompany = components['schemas']['AdminManagedCompany']
export type AdminManagedCompaniesPage = components['schemas']['AdminManagedCompaniesPage']
export type AccountDeletionRequest = components['schemas']['DeletionRequestView']
export type SimulationScenarioSummary = components['schemas']['SimulationScenarioSummary']
export type SimulationScenarioDetail = components['schemas']['SimulationScenarioDetail']
export type CompanySimulation = components['schemas']['SimulationResponse']
export type CompanySimulationPage = components['schemas']['SimulationHistoryPage']
export type AccountDeletionRequestState = AccountDeletionRequest['estado']
export type AdminDeletionRequest = components['schemas']['AdminDeletionRequestItem']
export type AdminDeletionRequestsPage = components['schemas']['AdminDeletionRequestsPage']
export type AdminDeletionDecision = components['schemas']['DeletionRequestResolve']['decision']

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
    trial_subscriptions: number
    simulated_subscriptions: number
    validated_professionals: number
  }
  monthly: Array<{
    month: string
    registrations: number
    eligible_company_registrations: number
    paid_conversions: number
    paid_subscriptions: number
    trial_subscriptions: number
    simulated_subscriptions: number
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
  disponible_comercialmente: boolean
  updated_at: string
  users: number
  suscripciones_protegidas: number
  current_users: number
  current_subscriptions: number
  trial_users: number
  trial_subscriptions: number
  scheduled_users: number
  scheduled_subscriptions: number
  historical_users: number
  pagos_pendientes: number
  modules: string[]
  limits: Record<string, number>
}

export type AdminPlanWrite = Omit<
  AdminPlanDto,
  | 'disponible_comercialmente' | 'id' | 'updated_at' | 'users' | 'suscripciones_protegidas'
  | 'current_users' | 'current_subscriptions' | 'trial_users' | 'trial_subscriptions'
  | 'scheduled_users' | 'scheduled_subscriptions' | 'historical_users' | 'pagos_pendientes'
>

export type AdminPlanModule = { codigo: string; nombre: string; descripcion: string | null }

export type AdminPlansCatalog = {
  items: AdminPlanDto[]
  modules: AdminPlanModule[]
  accounts_with_plan: number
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
    usuario_correo?: string | null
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

export type AdminMasterCollection = 'clusters' | 'activities' | 'structures' | 'taxpayer-types' | 'specialties'
export type AdminMasterCatalog = {
  clusters: AdminFinancialRecord[]
  activities: AdminFinancialRecord[]
  structures: AdminFinancialRecord[]
  taxpayer_types: AdminFinancialRecord[]
  specialties: AdminFinancialRecord[]
  audits: AdminNormativeCatalog['audits']
}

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

export type AdminTutorialState = components['schemas']['AdminTutorialWrite']['estado']
export type AdminTutorialAudience = components['schemas']['AdminTutorialWrite']['audiencia']
type GeneratedAdminTutorialWrite = components['schemas']['AdminTutorialWrite']
export type AdminTutorialWrite = Omit<
  GeneratedAdminTutorialWrite,
  'descripcion' | 'url_miniatura' | 'duracion_segundos' | 'estado' | 'orden_visualizacion'
> & {
  descripcion: string
  url_miniatura: string | null
  duracion_segundos: number | null
  estado: GeneratedAdminTutorialWrite['estado']
  orden_visualizacion: number
}
export type AdminTutorialDto = components['schemas']['AdminTutorialResponse']
export type AdminCommunication = components['schemas']['AdminCommunicationResponse']
export type AdminCommunicationWrite = components['schemas']['AdminCommunicationWrite']
export type AdminTutorialCatalog = components['schemas']['AdminTutorialCatalogResponse']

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
  totals: {
    incidents: number
    logs: number
    audits: number
    incident_states: { ABIERTA: number; REVISADA: number; RESUELTA: number }
  }
  total: number | null
  filter_options: Record<AdminOperationsAuditTab, { status: string[]; secondary: string[] }>
  /** Cursor de la página siguiente en consultas por pestaña; null cuando no hay más. */
  next_cursor: string | null
}

export type AdminOperationsAuditTab = 'incidents' | 'logs' | 'audits'
export type AdminOperationsAuditFilters = {
  q?: string
  status?: string
  secondary?: string
  date_from?: string
  date_to?: string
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
  profileState?: 'ACTIVO' | 'SUSPENDIDO' | 'INACTIVO'
}

export type AdminApplicationState = components['schemas']['AdminApplicationListItem']['estado']
export type AdminApplicationFile = {
  tipo: 'CV' | 'CREDENCIAL' | 'FOTO'
  nombre: string
  content_type: string
  size_bytes: number
  scan_status: string
  descarga: string
}
export type AdminApplicationListItem = components['schemas']['AdminApplicationListItem']
export type AdminApplicationsQuery = {
  page?: number
  pageSize?: number
  q?: string
  state?: AdminApplicationState
  order?: 'prioridad' | 'recientes'
}
export type AdminApplicationsPage = components['schemas']['AdminApplicationsPage']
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
  activation_pending?: boolean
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
  activation_delivery: 'LOCAL_SINK' | 'SMTP_REQUESTED' | 'NOT_APPLICABLE'
  decision_notice_delivery: 'LOCAL_SINK' | 'SMTP_REQUESTED' | 'NOT_AVAILABLE' | 'NOT_APPLICABLE'
}
export type AdminApplicationActivationResendResult = {
  id: string
  activation_delivery: 'LOCAL_SINK' | 'SMTP_REQUESTED'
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

export type ProfessionalApplicationResponse = { estado: 'RECIBIDA' }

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
  estado_disponibilidad: 'DISPONIBLE' | 'NO_DISPONIBLE'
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

const marketplaceReadRequests = new Map<string, Promise<unknown>>()

function marketplaceRead<T>(
  cacheKey: string,
  read?: () => Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  const existing = marketplaceReadRequests.get(cacheKey)
  if (existing) return existing as Promise<T>
  const pending = (read ? getCompanyOpenApiResponse<T>(read) : request<T>(cacheKey))
    .finally(() => marketplaceReadRequests.delete(cacheKey))
  marketplaceReadRequests.set(cacheKey, pending)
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
  return marketplaceRead<MarketplaceProfileResponse>(
    `/marketplace/professionals/${encodeURIComponent(professionalId)}`,
    () => apiClient.GET('/api/v1/marketplace/professionals/{professional_id}', {
      params: { path: { professional_id: professionalId } },
    }),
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
    () => apiClient.GET('/api/v1/marketplace/professionals/{professional_id}/reviews', {
      params: { path: { professional_id: professionalId }, query: {
        calificacion: query.calificacion,
        orden: query.orden,
        page: query.page,
        page_size: query.pageSize,
      } },
    }),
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
    () => apiClient.GET('/api/v1/marketplace/professionals/{professional_id}/availability', {
      params: { path: { professional_id: professionalId }, query: {
        service_id: query.serviceId,
        fecha_desde: query.fechaDesde,
        dias: query.dias,
      } },
    }),
  )
}

export async function createMarketplaceReservation(
  professionalId: string,
  payload: MarketplaceReservationRequest,
  idempotencyKey: string,
): Promise<MarketplaceReservationResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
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
  return getCompanyOpenApiResponse(() => apiClient.POST(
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

export async function cancelMarketplaceRequest(
  requestId: string,
  motivo: string,
): Promise<MarketplaceCompanyRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/cancel',
    { params: { path: { request_id: requestId } }, body: { motivo } },
  ))
}

export async function proposeMarketplaceReschedule(
  requestId: string,
  payload: { fecha_local: string; motivo: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reschedule',
    { params: { path: { request_id: requestId } }, body: payload },
  ))
}

export async function respondMarketplaceReschedule(
  requestId: string,
  proposalId: string,
  payload: { aceptar: boolean; motivo?: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reschedule/{proposal_id}/respond',
    { params: { path: { request_id: requestId, proposal_id: proposalId } }, body: payload },
  ))
}

export async function withdrawMarketplaceReschedule(
  requestId: string,
  proposalId: string,
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reschedule/{proposal_id}/withdraw',
    { params: { path: { request_id: requestId, proposal_id: proposalId } } },
  ))
}

export async function createMarketplaceCompanyReview(
  requestId: string,
  payload: { calificacion: number; comentario?: string },
): Promise<MarketplaceCompanyReviewDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/marketplace/requests/{request_id}/reviews',
    { params: { path: { request_id: requestId } }, body: payload },
  ))
}

export async function simulateMarketplacePaymentEvent(
  paymentId: string,
  type: MarketplacePaymentEventType,
): Promise<MarketplacePaymentStatusResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/me/mock-marketplace-payments/{payment_id}/events',
    { params: { path: { payment_id: paymentId } }, body: { type } },
  ))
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
  const companyId = getTabCompanyId()
  const csrfToken = await getCsrfToken()
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, companyId)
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
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/me/tutorials'))
}

export function getMyCollaboratorTutorials(): Promise<CollaboratorTutorial[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/tutorials'))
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
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/me/financial-input-schema'))
}

export type FinancialDraftRecord = {
  id: string
  empresa_id: string
  periodo: string
  version: number
  revision_borrador?: number
  estado: 'BORRADOR' | 'VIGENTE' | 'REEMPLAZADO'
  cluster: string
  utilidad_neta: string
  descuadre_balance: string
  balance_cuadrado: boolean
  observaciones: string | null
  valores: Record<string, string>
  periodo_cerrado?: boolean
  sin_actividad?: boolean
  cierre_completo?: boolean
  calidad_datos?: 'BORRADOR' | 'PERIODO_ABIERTO' | 'CIERRE_INCOMPLETO' | 'SIN_ACTIVIDAD_CONFIRMADA' | 'CIERRE_CONFIRMADO'
}

export type FinancialRecordVersion = {
  id: string
  version: number
  estado: 'VIGENTE' | 'REEMPLAZADO'
  creado_en: string
  reemplazado_en: string | null
  sustituido_por_version: number | null
}

export type CompanyFinancialIndicatorCatalogItem = {
  codigo: string
  factor: 'LIQUIDEZ' | 'SOLVENCIA' | 'GESTION' | 'RENTABILIDAD'
  nombre: string
  descripcion: string | null
  formula: string
  unidad: string | null
  version_formula: string
  umbral_bueno: string | null
  umbral_regular: string | null
  mejor_si_mayor: boolean | null
  es_principal: boolean
}

export type CompanyFinancialIndicatorCatalog = {
  indicadores: CompanyFinancialIndicatorCatalogItem[]
}

export type FinancialIndicatorSnapshot = {
  codigo: string
  factor: 'LIQUIDEZ' | 'SOLVENCIA' | 'GESTION' | 'RENTABILIDAD'
  nombre: string
  descripcion: string | null
  unidad: 'RATIO' | 'PORCENTAJE' | 'VECES' | 'DIAS' | null
  valor: string | null
  semaforo: 'VERDE' | 'AMARILLO' | 'ROJO' | 'NO_DISPONIBLE' | null
  estado_calculo: 'CALCULADO' | 'SIN_DATO' | 'NO_INTERPRETABLE'
  version_formula: string
  formula: string
  magnitudes: { codigo: string; version: string; expresion: string }[]
  metadata_snapshot_completa: boolean
  fecha_corte: string | null
  /** Umbrales guardados con este resultado; null para historial legacy sin copia. */
  umbral_bueno: string | null
  umbral_regular: string | null
  mejor_si_mayor: boolean | null
}

export type PersistedFinancialIndicator = FinancialIndicatorSnapshot & {
  id: string
  registro_financiero_id: string
}

export type FinancialIndicatorComparison = {
  periodo_a: { id: string; periodo: string; version: number }
  periodo_b: { id: string; periodo: string; version: number }
  indicadores: {
    codigo: string
    factor: PersistedFinancialIndicator['factor']
    nombre: string
    unidad: PersistedFinancialIndicator['unidad']
    mejor_si_mayor: boolean | null
    a: {
      valor: string | null
      semaforo: PersistedFinancialIndicator['semaforo']
      estado_calculo: PersistedFinancialIndicator['estado_calculo']
      unidad: PersistedFinancialIndicator['unidad']
      version_formula: string
      formula: string
      umbral_bueno: string | null
      umbral_regular: string | null
      mejor_si_mayor: boolean | null
      fecha_corte: string | null
    }
    b: {
      valor: string | null
      semaforo: PersistedFinancialIndicator['semaforo']
      estado_calculo: PersistedFinancialIndicator['estado_calculo']
      unidad: PersistedFinancialIndicator['unidad']
      version_formula: string
      formula: string
      umbral_bueno: string | null
      umbral_regular: string | null
      mejor_si_mayor: boolean | null
      fecha_corte: string | null
    }
    comparable: boolean
    motivo_no_comparable: string | null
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
  indicadores: FinancialIndicatorSnapshot[]
}

export type CompanyDashboard =
  paths['/api/v1/companies/{company_id}/dashboard']['get']['responses'][200]['content']['application/json']

export type CompanyDiagnostic =
  paths['/api/v1/companies/{company_id}/diagnostic']['get']['responses'][200]['content']['application/json']

export type CompanyDashboardObligation = CompanyDashboard['obligations']['items'][number]

export type CashDirection = 'COBRO' | 'PAGO'
export type CashMovementState = 'PROGRAMADO' | 'PARCIAL' | 'EJECUTADO' | 'VENCIDO' | 'CANCELADO'
export type CashMovementFilters = {
  fecha_corte?: string
  fecha_desde?: string
  fecha_hasta?: string
  tipo?: CashDirection
  estado?: CashMovementState
}
export type CashObligationSource = {
  obligacion_empresa_id: string
  codigo: string
  nombre: string
  estado_monto: 'NO_APLICA' | 'SIN_DATOS_PARA_ESTIMAR' | 'PENDIENTE_REVISION' | 'CERO_COMPROBADO' | 'ESTIMADO'
  traza_monto: Record<string, unknown> | null
}
export type CashMovementItem = {
  movimiento_id: string
  tipo: CashDirection
  concepto: string
  monto: string
  moneda: 'USD'
  fecha_prevista: string
  fecha_efectiva: string | null
  monto_ejecutado: string
  monto_pendiente: string
  estado: CashMovementState
  origen: 'MANUAL' | 'OBLIGACION'
  revision: number | null
  obligacion: CashObligationSource | null
  historial: Array<Record<string, unknown>>
  ejecuciones: Array<{
    ejecucion_id: string
    tipo_evento: 'EJECUCION' | 'REVERSO'
    monto: string
    fecha_efectiva: string
    revierte_ejecucion_id: string | null
  }>
}
export type CashFlowResponse = {
  empresa_id: string
  fecha_corte: string
  fecha_fin_proyeccion: string
  moneda: 'USD'
  saldo_inicial: {
    monto: string
    moneda: 'USD'
    fecha_corte: string
    revision: number
    historial: Array<Record<string, unknown>>
  } | null
  saldo_real: string
  saldo_proyectado_30_dias: string
  proyeccion: Array<{ fecha: string; saldo_cierre: string }>
  movimientos: CashMovementItem[]
  obligaciones_sin_monto: Array<{
    obligacion_empresa_id: string
    codigo: string
    nombre: string
    fecha_limite: string
    estado_monto: 'SIN_DATOS_PARA_ESTIMAR' | 'PENDIENTE_REVISION'
    traza_monto: Record<string, unknown> | null
  }>
}
export type CashOpeningBalanceRecord = {
  empresa_id: string
  monto: string
  moneda: 'USD'
  fecha_corte: string
  revision: number
  updated_at: string
}
export type CashMovementRecord = {
  movimiento_id: string
  empresa_id: string
  tipo: CashDirection
  concepto: string
  monto: string
  moneda: 'USD'
  fecha_prevista: string
  obligacion_empresa_id: string | null
  estado: 'PROGRAMADO' | 'CANCELADO'
  revision: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}
export type CashMovementWrite = {
  tipo: CashDirection
  concepto: string
  monto: string
  moneda?: 'USD'
  fecha_prevista: string
  obligacion_empresa_id?: string | null
}
export type CashSettlementWrite = { monto: string; fecha_efectiva: string }

function cashFlowPath(companyId: string): string {
  return `/companies/${encodeURIComponent(companyId)}/cash-flow`
}

function cashFlowQuery(filters: CashMovementFilters): string {
  const query = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value) })
  const encoded = query.toString()
  return encoded ? `?${encoded}` : ''
}

export function getCompanyCashFlow(companyId: string, filters: CashMovementFilters = {}): Promise<CashFlowResponse> {
  return request<CashFlowResponse>(`${cashFlowPath(companyId)}${cashFlowQuery(filters)}`)
}

async function mutateCashFlow<T>(path: string, method: 'POST' | 'PUT' | 'PATCH', payload: unknown): Promise<T> {
  const csrfToken = await getCsrfToken()
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(payload),
  })
}

export function setCashOpeningBalance(
  companyId: string,
  payload: { monto: string; fecha_corte: string; revision?: number },
): Promise<CashOpeningBalanceRecord> {
  return mutateCashFlow(cashFlowPath(companyId) + '/opening-balance', 'PUT', payload)
}

export function createCashMovement(companyId: string, payload: CashMovementWrite): Promise<CashMovementRecord> {
  return mutateCashFlow(cashFlowPath(companyId) + '/movements', 'POST', payload)
}

export function updateCashMovement(
  companyId: string,
  movementId: string,
  payload: CashMovementWrite & { revision: number },
): Promise<CashMovementRecord> {
  return mutateCashFlow(
    `${cashFlowPath(companyId)}/movements/${encodeURIComponent(movementId)}`,
    'PATCH',
    payload,
  )
}

export function cancelCashMovement(companyId: string, movementId: string, revision: number): Promise<CashMovementRecord> {
  return mutateCashFlow(
    `${cashFlowPath(companyId)}/movements/${encodeURIComponent(movementId)}/cancel`,
    'PATCH',
    { revision },
  )
}

export function recordCashSettlement(
  companyId: string,
  movementId: string,
  payload: CashSettlementWrite,
): Promise<Record<string, unknown>> {
  return mutateCashFlow(
    `${cashFlowPath(companyId)}/movements/${encodeURIComponent(movementId)}/settlements`,
    'POST',
    payload,
  )
}

export function reverseCashSettlement(
  companyId: string,
  movementId: string,
  executionId: string,
  payload: { fecha_efectiva: string },
): Promise<Record<string, unknown>> {
  return mutateCashFlow(
    `${cashFlowPath(companyId)}/movements/${encodeURIComponent(movementId)}/settlements/${encodeURIComponent(executionId)}/reverse`,
    'POST',
    payload,
  )
}

export async function exportCompanyCashFlow(companyId: string, filters: CashMovementFilters = {}): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${cashFlowPath(companyId)}/export.csv${cashFlowQuery(filters)}`, {
      credentials: 'include',
      headers: { Accept: 'text/csv' },
    })
  } catch {
    throw new ApiRequestError('No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.', 'NETWORK_ERROR', 0)
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null)
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiRequestError(error?.message ?? 'No pudimos exportar la caja.', error?.code ?? 'REQUEST_FAILED', response.status)
  }
  return response.blob()
}

export function getCompanyDiagnostic(companyId: string): Promise<CompanyDiagnostic> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/diagnostic',
    { params: { path: { company_id: companyId } } },
  ))
}

export type CompanyObligations =
  paths['/api/v1/companies/{company_id}/obligations']['get']['responses'][200]['content']['application/json']
export type CompanyObligationItem = CompanyObligations['items'][number]
export type ObligationGeneration =
  paths['/api/v1/companies/{company_id}/obligations/generate']['post']['responses'][200]['content']['application/json']
export type ObligationCompletion =
  paths['/api/v1/companies/{company_id}/obligations/{obligation_id}/complete']['patch']['responses'][200]['content']['application/json']
export type ReminderPreference =
  paths['/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder']['patch']['responses'][200]['content']['application/json']
export type ApiNotification = {
  id: string
  /** Solo en avisos de Empresa: la empresa a la que pertenece el destino (null en Administración). */
  empresa_id?: string | null
  tipo: string
  titulo: string
  mensaje: string
  prioridad: string
  leida: boolean
  enlace_destino: string | null
  created_at: string
}
export type NotificationList = {
  items: ApiNotification[]
  /** Cursor opaco para la página siguiente; null o ausente cuando no hay más. */
  next_cursor?: string | null
  /** Total sin leer del usuario, independiente de la página cargada. */
  unread_count?: number
}
export type NotificationPageQuery = { cursor?: string; limit?: number }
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
  email_queued_count: number
}

export type CollaboratorDashboardMetric = components['schemas']['CollaboratorDashboardMetric']
export type CollaboratorDashboard = components['schemas']['CollaboratorDashboardResponse']

export type SaveFinancialDraft = {
  periodo: string
  valores: Record<string, string>
  eliminar?: string[]
  revision_borrador?: number
  observaciones: string | null
  sin_actividad?: boolean
}

const financialRecordListRequests = new Map<string | null, Promise<FinancialDraftRecord[]>>()
const financialDraftRequests = new Map<string, Promise<FinancialDraftRecord>>()
const financialRecordHistoryRequests = new Map<string, Promise<FinancialRecordVersion[]>>()

export function getMyFinancialRecords(): Promise<FinancialDraftRecord[]> {
  const companyId = getTabCompanyId()
  const existing = financialRecordListRequests.get(companyId)
  if (existing) return existing
  const pending = request<FinancialDraftRecord[]>('/me/financial-records', undefined, companyId)
    .finally(() => { financialRecordListRequests.delete(companyId) })
  financialRecordListRequests.set(companyId, pending)
  return pending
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

export function getCompanyFinancialRecordHistory(
  companyId: string,
  recordId: string,
): Promise<FinancialRecordVersion[]> {
  const key = `${companyId}:${recordId}`
  const existing = financialRecordHistoryRequests.get(key)
  if (existing) return existing
  const pending = request<FinancialRecordVersion[]>(
    `/companies/${encodeURIComponent(companyId)}/financial-records/${encodeURIComponent(recordId)}/history`,
  ).finally(() => { financialRecordHistoryRequests.delete(key) })
  financialRecordHistoryRequests.set(key, pending)
  return pending
}

const financialIndicatorRequests = new Map<string, Promise<PersistedFinancialIndicator[]>>()
const financialComparisonRequests = new Map<string, Promise<FinancialIndicatorComparison>>()
const financialHistoryRequests = new Map<string, Promise<FinancialIndicatorHistoryRecord[]>>()
const companyDashboardRequests = new Map<string, Promise<CompanyDashboard>>()

export function getCompanyDashboard(companyId: string): Promise<CompanyDashboard> {
  const existing = companyDashboardRequests.get(companyId)
  if (existing) return existing
  const pending = getCompanyOpenApiResponse<CompanyDashboard>(() => apiClient.GET(
    '/api/v1/companies/{company_id}/dashboard',
    { params: { path: { company_id: companyId } } },
  )).finally(() => { companyDashboardRequests.delete(companyId) })
  companyDashboardRequests.set(companyId, pending)
  return pending
}

async function getCompanyOpenApiResponse<T>(
  read: () => Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  try {
    const { data, error, response } = await read()
    if (!response.ok || error !== undefined) {
      const envelope = typeof error === 'object' && error !== null
        ? (error as { error?: { message?: string; code?: string; field_errors?: Record<string, string[]> } }).error
        : undefined
      throw new ApiRequestError(
        envelope?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
        envelope?.code ?? 'REQUEST_FAILED',
        response.status,
        envelope?.field_errors,
      )
    }
    return data as T
  } catch (error) {
    if (error instanceof ApiRequestError) throw error
    throw new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  }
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

export function getCompanyFinancialIndicatorCatalog(
  companyId: string,
): Promise<CompanyFinancialIndicatorCatalog> {
  return request<CompanyFinancialIndicatorCatalog>(
    `/companies/${encodeURIComponent(companyId)}/financial-indicator-catalog`,
  )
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
  const companyId = getTabCompanyId()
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
  }, companyId)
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

const paymentMethodsRequests = new Map<string | null, Promise<PaymentMethod[]>>()

export function getPaymentMethods(): Promise<PaymentMethod[]> {
  const companyId = getTabCompanyId()
  const existing = paymentMethodsRequests.get(companyId)
  if (existing) return existing
  const pending = request<PaymentMethodRecord[]>('/me/payment-methods', undefined, companyId)
    .then(mapPaymentMethods)
    .finally(() => { paymentMethodsRequests.delete(companyId) })
  paymentMethodsRequests.set(companyId, pending)
  return pending
}

async function paymentMethodMutation(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<PaymentMethod[]> {
  const companyId = getTabCompanyId()
  const csrfToken = await getCsrfToken()
  const records = await request<PaymentMethodRecord[]>(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, companyId)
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
  onboarding_state?: CompanyOnboardingState
  onboarding_plan_code?: CompanyOnboardingPlanCode | null
}

export type CompanyOnboardingState =
  | 'PENDIENTE_TOUR'
  | 'PENDIENTE_PLAN'
  | 'PENDIENTE_EMPRESA'
  | 'COMPLETADO'
export type CompanyOnboardingPlanCode = 'ESENCIAL' | 'CRECIMIENTO' | 'CORPORATIVO'
export type CompanyOnboardingSnapshot = components['schemas']['CompanyOnboardingResponse']

export function completeCompanyTour(): Promise<CompanyOnboardingSnapshot> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/onboarding/tour-complete'))
}

export function simulateCompanyCheckout(
  planCode: CompanyOnboardingPlanCode,
): Promise<CompanyOnboardingSnapshot> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/onboarding/mock-checkout', {
    body: { plan_code: planCode },
  }))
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
export type CompanyOnboardingCatalogs = components['schemas']['CompanyOnboardingCatalogResponse']
export type RucFormatValidation = components['schemas']['RucFormatValidationResponse']
export type CompanyRegistrationRequest = components['schemas']['CompanyRegistrationRequest']
export type CompanyRegistrationResponse = components['schemas']['CompanyRegistrationResponse']
export type CompanyPatchRequest = components['schemas']['CompanyPatchRequest']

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
  ventas_anuales: string | number | null
  periodo_ventas_anuales: number | null
  fuente_clasificacion_tamano: 'VENTAS_ANUALES_DECLARADAS' | 'PERSONAL_REGISTRADO'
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

export type CompanyDemoMarker = components['schemas']['CompanyDemoResponse']

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export type CompanyExportKind = 'financial' | 'diagnostic' | 'simulation'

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

/** Datos personales y de perfil de la cuenta en sesión (PROD-13). */
export function getAccountExport(): Promise<Blob> {
  return downloadJsonExport('/account/export')
}

async function request<T>(
  path: string,
  init?: RequestInit,
  companyId = path.startsWith('/me/') ? getTabCompanyId() : null,
): Promise<T> {
  const options: RequestInit = { ...init, credentials: 'include' }
  if (companyId) {
    const headers = new Headers(init?.headers)
    headers.set('X-Empresa-Id', companyId)
    options.headers = headers
  }
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options)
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

/**
 * Solo desarrollo local: ruta del último enlace de verificación escrito en el buzón local de correo
 * (no hay proveedor de correo todavía). El backend solo expone esta ruta con SAFE_ENVIRONMENT=local.
 */
export function getLocalVerificationLink(correo: string): Promise<{ ruta: string }> {
  return getLocalEmailRoute(correo, 'verificacion')
}

export type LocalEmailRouteKind = 'verificacion' | 'activacion-colaborador' | 'restablecimiento'

export function getLocalEmailRoute(
  correo: string,
  kind: LocalEmailRouteKind,
): Promise<{ ruta: string }> {
  return request<{ ruta: string }>(`/dev/correos/${kind}?${new URLSearchParams({ correo }).toString()}`)
}

export function getLocalProfessionalApplicationNotice(
  correo: string,
): Promise<{ asunto: string; mensaje: string }> {
  return request<{ asunto: string; mensaje: string }>(
    `/dev/correos/aviso-postulacion?${new URLSearchParams({ correo }).toString()}`,
  )
}

export function getCurrentLegalDocuments(): Promise<LegalDocument[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/legal/documents/current'))
}

export type PublicContactRequestInput = {
  nombres: string
  apellidos: string
  empresa: string
  correo: string
  intereses: string[]
  mensaje: string
  documento_privacidad_id: string
  consentimiento_privacidad: true
}

export type PublicContactRequestReceipt = {
  solicitud_id: string
  estado: 'RECIBIDA' | 'EN_REVISION' | 'CONTACTADA' | 'CERRADA'
  recibida_en: string
  correo_notificado: false
}

export async function submitPublicContactRequest(
  payload: PublicContactRequestInput,
  idempotencyKey: string,
): Promise<PublicContactRequestReceipt> {
  const csrfToken = await getCsrfToken()
  return request<PublicContactRequestReceipt>('/public/contact-requests', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(payload),
  })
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
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/catalogs/company-onboarding'))
}

export function validateCompanyRuc(ruc: string): Promise<RucFormatValidation> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/catalogs/company-onboarding/validate-ruc',
    { body: { ruc } },
  ))
}

export async function registerCompany(
  payload: CompanyRegistrationRequest,
): Promise<CompanyRegistrationResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/companies', { body: payload }))
}

export function getOwnedCompanies(): Promise<OwnedCompanyRecord[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/companies'))
}

export function getCompanyDemoMarker(): Promise<CompanyDemoMarker> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/tour/company-demo'))
}

export function activateOwnedCompany(id: string): Promise<{ active_company_id: string }> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/activate',
    { params: { path: { company_id: id } } },
  ))
}

export function updateOwnedCompany(
  id: string,
  payload: components['schemas']['CompanyPatchRequest'],
): Promise<components['schemas']['CompanyRecordResponse']> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}',
    { params: { path: { company_id: id } }, body: payload },
  ))
}

export function getCompanyObligations(
  companyId: string,
  fechaLimiteDesde: string,
  fechaLimiteHasta: string,
  asOf: string,
): Promise<CompanyObligations> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/obligations',
    {
      params: {
        path: { company_id: companyId },
        query: {
          fecha_limite_desde: fechaLimiteDesde,
          fecha_limite_hasta: fechaLimiteHasta,
          as_of: asOf,
        },
      },
    },
  ))
}

export function getCompanyObligation(
  companyId: string,
  obligationId: string,
  asOf: string,
): Promise<CompanyObligationItem> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/obligations/{obligation_id}',
    {
      params: {
        path: { company_id: companyId, obligation_id: obligationId },
        query: { as_of: asOf },
      },
    },
  ))
}

export async function updateCompanyObligationReminder(
  companyId: string,
  obligationId: string,
  activo: boolean,
  diasAnticipacion = 7,
): Promise<ReminderPreference> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder',
    {
      params: { path: { company_id: companyId, obligation_id: obligationId } },
      body: { activo, dias_anticipacion: diasAnticipacion },
    },
  ))
}

export function getNotifications(query: NotificationPageQuery = {}): Promise<NotificationList> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/notifications', {
    params: { query: { cursor: query.cursor, limit: query.limit } },
  }))
}

export async function markNotificationRead(id: string): Promise<{ id: string; leida: true; read_at: string }> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/notifications/{notification_id}/read',
    { params: { path: { notification_id: id } } },
  ))
}

export function getCollaboratorNotificationPreferences(): Promise<CollaboratorNotificationPreferences> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/notification-preferences'))
}

export async function updateCollaboratorNotificationPreference(
  category: CollaboratorNotificationCategory,
  patch: Partial<Pick<CollaboratorNotificationPreference, 'correo_activo' | 'frecuencia'>>,
): Promise<CollaboratorNotificationPreference> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/notification-preferences/{category}',
    { params: { path: { category } }, body: patch },
  ))
}

export function getCollaboratorNotifications(query: NotificationPageQuery = {}): Promise<NotificationList> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/notifications', {
    params: { query: { cursor: query.cursor, limit: query.limit } },
  }))
}

export async function markCollaboratorNotificationRead(id: string): Promise<CollaboratorNotificationRead> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/notifications/{notification_id}/read',
    { params: { path: { notification_id: id } } },
  ))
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
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/obligations/generate',
    {
      params: { path: { company_id: companyId } },
      body: { periodo_desde: periodoDesde, periodo_hasta: periodoHasta },
    },
  ))
}

export function completeCompanyObligation(
  companyId: string,
  obligationId: string,
  notas?: string,
): Promise<ObligationCompletion> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}/obligations/{obligation_id}/complete',
    {
      params: { path: { company_id: companyId, obligation_id: obligationId } },
      body: { notas: notas ?? null },
    },
  ))
}

export function registerAccount(payload: RegistrationRequest): Promise<RegistrationResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/register', { body: payload }))
}

export function verifyEmail(token: string): Promise<{ email_verified: true }> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/verify-email', { body: { token } }))
}

export function getCurrentUser(): Promise<LoginResponse> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/auth/me'))
}

export function getMyCollaboratorProfile(): Promise<CollaboratorProfileDto> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/profile'))
}

export function getMyCollaboratorDashboard(): Promise<CollaboratorDashboard> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/dashboard'))
}

export async function updateMyCollaboratorProfile(
  payload: CollaboratorProfilePatch,
): Promise<CollaboratorProfileDto> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/profile',
    { body: payload },
  ))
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
  | 'CANCELADA'
  | 'CADUCADA'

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
  respuesta_expira_at: string | null
  motivo_rechazo: string | null
  motivo_cancelacion: string | null
  contacto_liberado_at: string | null
    conflicto_horario: boolean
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
    zona_horaria: string
    reprogramacion_pendiente: MarketplaceRescheduleProposalDto | null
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
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/requests',
    { params: { query: { page, page_size: 50 } } },
  ))
}

export function getMyCollaboratorRequest(id: string): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/requests/{request_id}',
    { params: { path: { request_id: id } } },
  ))
}

export async function acceptMyCollaboratorRequest(
  id: string,
  payload?: components['schemas']['CollaboratorRequestAcceptRequest'],
): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/accept',
    {
      params: { path: { request_id: id } },
      ...(payload ? { body: payload } : {}),
    },
  ))
}

export async function rejectMyCollaboratorRequest(
  id: string, motivo: string,
): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reject',
    { params: { path: { request_id: id } }, body: { motivo } },
  ))
}

export async function completeMyCollaboratorRequest(id: string): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/complete',
    { params: { path: { request_id: id } } },
  ))
}

export async function cancelMyCollaboratorAppointment(
  id: string,
  motivo: string,
): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/cancel',
    { params: { path: { request_id: id } }, body: { motivo } },
  ))
}

export async function proposeMyCollaboratorReschedule(
  id: string,
  payload: { fecha_local: string; motivo: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reschedule',
    { params: { path: { request_id: id } }, body: payload },
  ))
}

export async function respondMyCollaboratorReschedule(
  id: string,
  proposalId: string,
  payload: { aceptar: boolean; motivo?: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reschedule/{proposal_id}/respond',
    { params: { path: { request_id: id, proposal_id: proposalId } }, body: payload },
  ))
}

export async function withdrawMyCollaboratorReschedule(
  id: string,
  proposalId: string,
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reschedule/{proposal_id}/withdraw',
    { params: { path: { request_id: id, proposal_id: proposalId } } },
  ))
}

export function getMyCollaboratorServices(page = 1, activeOnly = false): Promise<CollaboratorServicesPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/services',
    { params: { query: { page, page_size: 100, active_only: activeOnly } } },
  ))
}

export async function createMyCollaboratorService(
  payload: CollaboratorServiceInput, idempotencyKey: string,
): Promise<CollaboratorServiceDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/services',
    { params: { header: { 'Idempotency-Key': idempotencyKey } }, body: payload },
  ))
}

export async function updateMyCollaboratorService(
  id: string, payload: Partial<CollaboratorServiceInput & { activo: boolean }>,
): Promise<CollaboratorServiceDto> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/services/{service_id}',
    { params: { path: { service_id: id } }, body: payload },
  ))
}

export function getAdminManagedUsers(
  input: AdminManagedUsersQuery = {},
): Promise<AdminManagementPage<AdminManagedUser>> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/management/users',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
          sin_empresa: input.withoutCompany ? true : undefined,
        },
      },
    },
  ))
}

export function getAdminDashboardMetrics(): Promise<AdminDashboardMetrics> {
  return request('/admin/dashboard-metrics')
}

export function getAdminManagedCompanies(
  input: AdminManagedCompaniesQuery = {},
): Promise<AdminManagedCompaniesPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/management/companies',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
        },
      },
    },
  ))
}

export function getAdminManagedCollaborators(
  input: AdminManagedCollaboratorsQuery = {},
): Promise<AdminManagementPage<AdminManagedCollaborator>> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/management/collaborators',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado_cuenta: input.accountState,
          estado_perfil: input.profileState,
        },
      },
    },
  ))
}

export function getAdminApplications(
  input: AdminApplicationsQuery = {},
): Promise<AdminApplicationsPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/applications',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
          orden: input.order,
        },
      },
    },
  ))
}

export function getAdminApplication(id: string): Promise<AdminApplicationDetail> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/applications/{application_id}',
    { params: { path: { application_id: id } } },
  ))
}

export async function reviewAdminApplication(
  id: string,
  input: AdminApplicationReviewInput,
): Promise<AdminApplicationReviewResult> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/applications/{application_id}/review',
    { params: { path: { application_id: id } }, body: input },
  ))
}

export async function resendAdminApplicationActivation(
  id: string,
): Promise<AdminApplicationActivationResendResult> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/applications/{application_id}/activation/resend',
    { params: { path: { application_id: id } } },
  ))
}

export async function stepUpAdminAuthorization(code: string): Promise<AdminAuthorization> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/step-up',
    { body: { code } },
  ))
}

export async function getAdminAuthorization(): Promise<AdminAuthorization> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/me/authorization'))
}

export async function updateAdminManagedUserState(
  userId: string,
  state: 'ACTIVO' | 'SUSPENDIDO',
): Promise<{ id: string; estado: 'ACTIVO' | 'SUSPENDIDO' }> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/admin/management/users/{user_id}/state',
    { params: { path: { user_id: userId } }, body: { estado: state } },
  ))
}

// --- Indicadores principales por empresa (antes solo en memoria del navegador) ---

export async function getMainIndicators(companyId: string): Promise<string[]> {
  const result = await getCompanyOpenApiResponse<{ codigos: string[] }>(() => apiClient.GET(
    '/api/v1/companies/{company_id}/main-indicators',
    { params: { path: { company_id: companyId } } },
  ))
  return result.codigos
}

export async function saveMainIndicators(companyId: string, codigos: string[]): Promise<string[]> {
  const result = await getCompanyOpenApiResponse<{ codigos: string[] }>(() => apiClient.PUT(
    '/api/v1/companies/{company_id}/main-indicators',
    { params: { path: { company_id: companyId } }, body: { codigos } },
  ))
  return result.codigos
}

// --- Simulador (D65): catálogo publicado por el Admin, ejecución e historial en el servidor ---

export function getSimulationScenarios(): Promise<SimulationScenarioSummary[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/simulation-scenarios'))
}

export function getSimulationScenario(scenarioId: string): Promise<SimulationScenarioDetail> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/simulation-scenarios/{scenario_id}',
    { params: { path: { scenario_id: scenarioId } } },
  ))
}

export function runCompanySimulation(
  companyId: string,
  scenarioId: string,
  inputs: Record<string, number>,
  financialBaseRecordId?: string,
): Promise<CompanySimulation> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/simulations',
    {
      params: { path: { company_id: companyId } },
      body: {
        scenario_id: scenarioId,
        inputs,
        ...(financialBaseRecordId ? { registro_financiero_base_id: financialBaseRecordId } : {}),
      },
    },
  ))
}

export function getCompanySimulations(
  companyId: string,
  page = 1,
  pageSize = 10,
): Promise<CompanySimulationPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/simulations',
    { params: { path: { company_id: companyId }, query: { page, page_size: pageSize } } },
  ))
}

export function getCompanySimulation(companyId: string, simulationId: string): Promise<CompanySimulation> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/simulations/{simulation_id}',
    { params: { path: { company_id: companyId, simulation_id: simulationId } } },
  ))
}

export async function getAccountDeletionRequest(): Promise<AccountDeletionRequest | null> {
  const result = await getCompanyOpenApiResponse<{ solicitud: AccountDeletionRequest | null }>(() => apiClient.GET('/api/v1/account/deletion-request'))
  return result.solicitud ?? null
}

export async function createAccountDeletionRequest(motivo?: string): Promise<AccountDeletionRequest> {
  const result = await getCompanyOpenApiResponse<{ solicitud: AccountDeletionRequest | null }>(() => apiClient.POST(
    '/api/v1/account/deletion-request',
    { body: { confirmacion: 'ELIMINAR', motivo: motivo?.trim() || null } },
  ))
  if (!result.solicitud) throw new Error('No pudimos registrar la solicitud. Intenta nuevamente.')
  return result.solicitud
}

export async function cancelAccountDeletionRequest(): Promise<AccountDeletionRequest> {
  const result = await getCompanyOpenApiResponse<{ solicitud: AccountDeletionRequest | null }>(() => apiClient.POST('/api/v1/account/deletion-request/cancel'))
  if (!result.solicitud) throw new Error('No pudimos cancelar la solicitud. Intenta nuevamente.')
  return result.solicitud
}

export function getAdminDeletionRequests(input: {
  page?: number
  pageSize?: number
  q?: string
  state?: AccountDeletionRequestState
} = {}): Promise<AdminDeletionRequestsPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/deletion-requests',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
        },
      },
    },
  ))
}

export function resolveAdminDeletionRequest(
  requestId: string,
  decision: AdminDeletionDecision,
  nota: string,
): Promise<AccountDeletionRequest> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/deletion-requests/{request_id}/resolve',
    { params: { path: { request_id: requestId } }, body: { decision, nota } },
  ))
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

export function getAdminMasterCatalog(): Promise<AdminMasterCatalog> {
  return request<AdminMasterCatalog>('/admin/master-catalog')
}

export async function createAdminMasterCatalogRecord(
  collection: AdminMasterCollection,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminFinancialRecord>(`/admin/master-catalog/${collection}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(input),
  })
}

export async function updateAdminMasterCatalogRecord(
  collection: AdminMasterCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminFinancialRecord>(`/admin/master-catalog/${collection}/${encodeURIComponent(id)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(input),
  })
}

export function getAdminSimulationCatalog(): Promise<AdminSimulationCatalog> {
  return request<AdminSimulationCatalog>('/admin/simulation-catalog')
}

export function getAdminTutorialCatalog(): Promise<AdminTutorialCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/tutorials'))
}

export function getAdminOperationsAudit(
  offset = 0,
  tab?: AdminOperationsAuditTab,
  filters: AdminOperationsAuditFilters = {},
  cursor?: string | null,
): Promise<AdminOperationsAuditPage> {
  const query = new URLSearchParams({ offset: String(offset) })
  if (tab) query.set('tab', tab)
  if (cursor) query.set('cursor', cursor)
  for (const [key, value] of Object.entries(filters)) {
    if (value?.trim()) query.set(key, value.trim())
  }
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

export function createAdminTutorial(input: AdminTutorialWrite): Promise<AdminTutorialDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/tutorials', { body: input }))
}

export function updateAdminTutorial(
  id: string,
  input: AdminTutorialWrite,
): Promise<AdminTutorialDto> {
  return getCompanyOpenApiResponse(() => apiClient.PUT(
    '/api/v1/admin/tutorials/{tutorial_id}',
    { params: { path: { tutorial_id: id } }, body: input },
  ))
}

export function deleteAdminTutorial(id: string): Promise<void> {
  return getCompanyOpenApiResponse<void>(() => apiClient.DELETE(
    '/api/v1/admin/tutorials/{tutorial_id}',
    { params: { path: { tutorial_id: id } } },
  ))
}

export function getAdminCommunications(): Promise<AdminCommunication[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/communications'))
}

export function createAdminCommunication(input: AdminCommunicationWrite): Promise<AdminCommunication> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/communications', { body: input }))
}

export function updateAdminCommunication(id: string, input: AdminCommunicationWrite): Promise<AdminCommunication> {
  return getCompanyOpenApiResponse(() => apiClient.PUT(
    '/api/v1/admin/communications/{communication_id}',
    { params: { path: { communication_id: id } }, body: input },
  ))
}

/** Publicar reparte el comunicado a su audiencia; archivar lo retira del listado vigente. */
export function changeAdminCommunicationState(id: string, action: 'publish' | 'archive'): Promise<AdminCommunication> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/communications/{communication_id}/{action}',
    { params: { path: { communication_id: id, action } } },
  ))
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

export type AdminHealthMethodology =
  paths['/api/v1/admin/financial-catalog/health-methodology']['get']['responses'][200]['content']['application/json']

export function getAdminHealthMethodology(): Promise<AdminHealthMethodology> {
  return request<AdminHealthMethodology>('/admin/financial-catalog/health-methodology')
}

export async function updateAdminHealthMethodology(input: {
  validada: boolean
  puntos_amarillo: number
}): Promise<AdminHealthMethodology> {
  const csrfToken = await getCsrfToken()
  return request<AdminHealthMethodology>('/admin/financial-catalog/health-methodology', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(input),
  })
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

export async function submitAdminNormativeRuleReview(
  id: string,
  input: { motivo: string },
): Promise<AdminNormativeRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminNormativeRecord>(
    `/admin/normative-catalog/rules/${encodeURIComponent(id)}/submit-review`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    },
  )
}

export async function reviewAdminNormativeRule(
  id: string,
  input: {
    decision: 'APROBAR' | 'DEVOLVER'
    formula_fecha_validada: boolean
    formula_monto_validada: boolean
    motivo: string
  },
): Promise<AdminNormativeRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminNormativeRecord>(
    `/admin/normative-catalog/rules/${encodeURIComponent(id)}/review`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    },
  )
}

export async function publishAdminNormativeRule(
  id: string,
  input: { motivo: string },
): Promise<AdminNormativeRecord> {
  const csrfToken = await getCsrfToken()
  return request<AdminNormativeRecord>(
    `/admin/normative-catalog/rules/${encodeURIComponent(id)}/publish`,
    {
      method: 'POST',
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
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/login', {
    body: { correo, password, recordarme, mfa_code: mfaCode },
  }))
}

export async function logoutAccount(): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/logout'))
}

export async function updateAccount(payload: AccountPatch): Promise<AccountResponse> {
  const { email, ...editable } = payload
  return getCompanyOpenApiResponse(() => apiClient.PATCH('/api/v1/account', {
    body: { ...editable, ...(email === undefined ? {} : { correo: email }) },
  }))
}

export function getAccountPreferences(): Promise<UserPreferences> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/account/preferences'))
}

export async function updateAccountPreferences(payload: PreferencePatch): Promise<UserPreferences> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH('/api/v1/account/preferences', { body: payload }))
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/account/password/change', {
    body: { current_password: currentPassword, new_password: newPassword },
  }))
}

export async function requestPasswordReset(correo: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/password/forgot', {
    body: { correo },
  }))
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/password/reset', {
    body: { token, password },
  }))
}

export async function activateCollaboratorAccount(token: string, password: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/activate-collaborator', {
    body: { token, password },
  }))
}

export async function setupMfa(password: string): Promise<MfaSetupResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/account/mfa/setup', { body: { password } }))
}

export async function enableMfa(code: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/account/mfa/enable', { body: { code } }))
}

export async function disableMfa(code: string, password: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.DELETE('/api/v1/account/mfa', {
    body: { code, password },
  }))
}
