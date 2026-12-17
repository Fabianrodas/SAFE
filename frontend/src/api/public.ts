import type { ServiceIconKey } from '@/portal/colaborador/iconos-servicio'

import type { components, paths } from './generated/schema'
import type { MarketplaceRescheduleProposalDto } from './marketplace'

export { ApiRequestError } from './client'
export * from './notifications'
export * from './billing'
export * from './finance'
export * from './financial-imports'
export * from './admin'
export * from './marketplace'
export * from './companies'
export * from './collaborators'
export * from './cash-flow'
export * from './tutorials'
export * from './onboarding'
export * from './exports'
export * from './public-access'
export * from './identity'
export * from './admin-management'
export * from './admin-content'
export { getAdminNormativeCatalog, createAdminNormativeRecord, updateAdminNormativeRecord, submitAdminNormativeRuleReview, reviewAdminNormativeRule, publishAdminNormativeRule, getAdminMasterCatalog, createAdminMasterCatalogRecord, updateAdminMasterCatalogRecord, getAdminSimulationCatalog, createAdminSimulationRecord, updateAdminSimulationRecord } from './admin-adapters'
export * from './obligations'
export {
  getCompanySimulation, getCompanySimulations, getSimulationScenario, getSimulationScenarios, runCompanySimulation,
  type CompanySimulation, type CompanySimulationPage, type SimulationScenarioDetail, type SimulationScenarioSummary,
} from './simulations'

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

export type AdminNormativeRecord = Record<string, unknown> & { id: string }

/** Compatibility type for the generic Admin tables; the wire DTO is defined in api/admin.ts. */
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

export type AdminFinancialRecord = Record<string, unknown> & { id: string }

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
type GeneratedCashMovementItem = paths['/api/v1/companies/{company_id}/cash-flow']['get']['responses'][200]['content']['application/json']['movimientos'][number]
export type CashMovementItem = GeneratedCashMovementItem & {
  historial: NonNullable<GeneratedCashMovementItem['historial']>
  ejecuciones: NonNullable<GeneratedCashMovementItem['ejecuciones']>
}
type GeneratedCashFlowResponse = paths['/api/v1/companies/{company_id}/cash-flow']['get']['responses'][200]['content']['application/json']
export type CashFlowResponse = Omit<GeneratedCashFlowResponse, 'movimientos'> & { movimientos: CashMovementItem[] }
export type CashOpeningBalanceRecord = paths['/api/v1/companies/{company_id}/cash-flow/opening-balance']['put']['responses'][200]['content']['application/json']
export type CashMovementRecord = paths['/api/v1/companies/{company_id}/cash-flow/movements']['post']['responses'][201]['content']['application/json']
export type CashExecutionRecord = paths['/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/settlements']['post']['responses'][201]['content']['application/json']
export type CashMovementWrite = {
  tipo: CashDirection
  concepto: string
  monto: string
  moneda?: 'USD'
  fecha_prevista: string
  obligacion_empresa_id?: string | null
}
export type CashSettlementWrite = { monto: string; fecha_efectiva: string }

export type CompanyObligations =
  paths['/api/v1/companies/{company_id}/obligations']['get']['responses'][200]['content']['application/json']
export type CompanyObligationItem = CompanyObligations['items'][number]
export type ObligationGeneration =
  paths['/api/v1/companies/{company_id}/obligations/generate']['post']['responses'][200]['content']['application/json']
export type ObligationCompletion =
  paths['/api/v1/companies/{company_id}/obligations/{obligation_id}/complete']['patch']['responses'][200]['content']['application/json']
export type ReminderPreference =
  paths['/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder']['patch']['responses'][200]['content']['application/json']
export type CollaboratorDashboardMetric = components['schemas']['CollaboratorDashboardMetric']
export type CollaboratorDashboard = components['schemas']['CollaboratorDashboardResponse']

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

export type CompanyExportKind = 'financial' | 'diagnostic' | 'simulation'

/** Datos personales y de perfil de la cuenta en sesión (PROD-13). */

/**
 * Solo desarrollo local: ruta del último enlace de verificación escrito en el buzón local de correo
 * (no hay proveedor de correo todavía). El backend solo expone esta ruta con SAFE_ENVIRONMENT=local.
 */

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

// Generic Admin tables keep their legacy row shape; api/admin.ts retains the generated DTOs.

/** Publicar reparte el comunicado a su audiencia; archivar lo retira del listado vigente. */
