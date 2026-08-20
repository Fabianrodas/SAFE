# Contrato HTTP previsto de SAFE

## Estado, alcance y fuentes

Este documento especifica la API futura que reemplazará gradualmente el estado mock de `frontend/src`. No describe una API existente ni autoriza implementar decisiones de producto aún abiertas. La evidencia principal es `frontend/src/App.tsx`, `auth/AuthContext.tsx`, `portal/PortalDataContext.tsx`, `portal/types.ts`, `portal/admin/data/AdminDataContext.tsx`, `portal/admin/types.ts`, semillas, catálogos, cálculos y todas las pantallas. Las fronteras, reglas de seguridad y propiedad corresponden a `backend/ARCHITECTURE.md`.

Toda ruta comienza con `/api/v1`. Los nombres HTTP usan `snake_case`; el cliente generado traduce únicamente en view models si una pantalla conserva `camelCase`. `admin` es una superficie autorizada: cada comando llama al módulo dueño y jamás existe una ruta genérica que acepte un nombre de colección arbitrario.

## Convenciones globales

### Transporte, sesión y CSRF

- HTTPS obligatorio. JSON UTF-8 salvo carga/descarga de archivos.
- Sesión opaca en cookie `safe_session`, `HttpOnly`, `Secure`, `Path=/`, con `SameSite` decidido por despliegue. El servidor rota el identificador al autenticar, elevar privilegios o completar MFA, y aplica expiración absoluta e inactiva.
- Toda operación autenticada no segura (`POST`, `PUT`, `PATCH`, `DELETE`) exige `X-CSRF-Token` ligado a la sesión y validación de `Origin`; `SameSite` y CORS no sustituyen esta defensa. Los endpoints públicos de comando no usan CSRF, pero sí rate limit y controles antiabuso.
- `X-Request-Id` puede enviarse como UUID; el servidor devuelve uno válido en todas las respuestas y lo registra sin secretos. `trace_id` del error coincide con ese valor.
- Autenticación, rol, permiso, membresía de empresa, estado y entitlement se verifican en el servidor en cada request. Para recursos fuera de alcance se responde `404` sin confirmar su existencia.

### Envoltorios y códigos

Éxito singular: `{ "data": T }`. Lista: `{ "data": T[], "meta": PaginationMeta }`. Un `DELETE` exitoso responde `204` sin body. Creación responde `201`; comando aceptado asíncrono, `202`; lectura/actualización, `200`.

```ts
type FieldViolation = { field: string; code: string; message: string };
type ApiError = {
  error: {
    code: string;                 // estable, SCREAMING_SNAKE_CASE
    message: string;              // seguro para UI
    details: FieldViolation[];    // [] cuando no aplica
    trace_id: string;
    retryable: boolean;
  };
};
type PaginationMeta = {
  page: number; page_size: number; total_items: number;
  total_pages: number; has_next: boolean; has_previous: boolean;
};
```

Estados: `400 MALFORMED_REQUEST`, `401 AUTHENTICATION_REQUIRED|INVALID_CREDENTIALS|MFA_REQUIRED`, `403 PERMISSION_DENIED|CSRF_FAILED|RECENT_AUTH_REQUIRED|ENTITLEMENT_REQUIRED`, `404 RESOURCE_NOT_FOUND|CONTRACT_GATE_CLOSED`, `409 STATE_CONFLICT|DUPLICATE_RESOURCE|IDEMPOTENCY_CONFLICT|SLOT_UNAVAILABLE|ACTIVE_SUBSCRIPTIONS`, `410 CHALLENGE_EXPIRED`, `412 VERSION_MISMATCH`, `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`, `422 VALIDATION_ERROR|BUSINESS_RULE_VIOLATION|FORMULA_INVALID`, `429 RATE_LIMITED`, `500 INTERNAL_SERVER_ERROR`, `503 DEPENDENCY_UNAVAILABLE`. Cada código tiene ese único estado HTTP canónico. Todo endpoint puede responder `500 INTERNAL_SERVER_ERROR` de forma implícita; usa el mismo `ApiError`, mensaje genérico, `details: []`, `retryable: false` y nunca expone excepción, stack ni datos internos, por lo que no se repite engañosamente en cada fila. `Retry-After` acompaña `429/503` cuando sea calculable.

### Consulta, orden y filtros

Toda lista paginada acepta `page` (entero, inicial `1`), `page_size` (entero `1..100`, inicial `20`) y `sort` (lista separada por comas; prefijo `-` descendente). `search` (texto normalizado, máximo 200) se acepta únicamente cuando la fila del endpoint lo documenta porque el recurso es buscable; no se inventa búsqueda para listas por identidad, relación o secuencia temporal. Cada endpoint declara sus filtros y campos ordenables; un campo desconocido produce `422`. Fechas de filtro usan `from`/`to` inclusivos. No se usa paginación solo cliente para colecciones del servidor.

### Fechas, dinero, porcentajes y redondeo

- Fecha: ISO-8601 `YYYY-MM-DD`; período mensual: primer día del mes; instante: RFC 3339 con zona (`2026-08-20T14:30:00-05:00`); hora: `HH:mm`; zona: IANA. El servidor es la fuente del tiempo.
- `DecimalString` coincide con `^-?\d+(\.\d+)?$`. Dinero y resultados decimales se reciben/devuelven como string; nunca como número JSON. `Money = { amount: DecimalString; currency: "USD" }` salvo futura moneda habilitada.
- Tasas con sufijo `_ratio` son proporciones (`0.15` = 15 %); valores con `_percent` son puntos porcentuales. Cálculo con `Decimal`, precisión interna suficiente y cuantización monetaria a 2 decimales con `ROUND_HALF_EVEN`, excepto regla normativa versionada que declare otra escala/modo. Los totales no se recomponen desde importes ya formateados.

### Idempotencia y concurrencia

- `Idempotency-Key` (UUID, alcance actor+ruta, retención mínima 24 h) es obligatorio en creación de empresa, borrador financiero, publicación, simulación, solicitud/reserva, cambios/cancelación de suscripción, alta de método de pago, postulaciones, aprobaciones y comunicaciones. Repetir misma clave/body devuelve la respuesta original; distinta huella, `409 IDEMPOTENCY_CONFLICT`.
- DTO mutable incluye `version` entero técnico. `PATCH/PUT` exige `If-Match: "<version>"`; éxito incrementa `version`; discrepancia responde `412 VERSION_MISMATCH` con detalle del campo `version`. `ETag` se devuelve en lecturas singulares.
- Aceptar/rechazar solicitud, cumplir obligación, definir método predeterminado y publicar son transiciones atómicas. Doble transición devuelve la respuesta idempotente o `409 STATE_CONFLICT`.

### OpenAPI y cliente TypeScript

FastAPI/Pydantic 2 publicará OpenAPI 3.1 como artefacto versionado. CI valida compatibilidad, genera un cliente TypeScript (tipos, operaciones y errores; no lógica de negocio) y falla ante drift. El frontend consumirá ese cliente detrás de una data layer; view models adaptarán `snake_case`, strings decimales, fechas y metadata visual. Nunca se editará a mano código generado. Una pantalla migra solo cuando lectura, escritura, permisos, errores, concurrencia y estados tengan paridad.

## Catálogo reutilizable de DTOs

Convenciones abreviadas: `UUID`, `Date`, `DateTime`, `Time`, `IanaTimezone`, `Email`, `Url`, `DecimalString`; `Nullable<T>` permite `null`. Todos los DTO de entidad mutable incluyen `version`, aunque el mock no lo tenga.

### Identidad, preferencias y contenido

```ts
type Role = "EMPRESA" | "COLABORADOR" | "ADMIN"; // sujeto a GATE-ROL
type Permission = { code: string; module: string; description: string };
type AuthUserDto = {
  id: UUID; role: Role; nombres: string; apellidos: string; correo: Email;
  telefono: Nullable<string>; pais: string; ciudad: string; iniciales: string;
  correo_verificado: boolean; mfa_habilitado: boolean; colaborador_id: Nullable<UUID>;
  permissions: string[]; active_company_id: Nullable<UUID>; last_authenticated_at: DateTime; version: number;
};
type LoginRequest = { correo: Email; password: string };
type LoginResult = { user: Nullable<AuthUserDto>; challenge: Nullable<{ challenge_id: UUID; method: "TOTP"; expires_at: DateTime }> };
type SignupRequest = { nombres: string; apellidos: string; correo: Email; password: string; legal_acceptances: LegalAcceptanceInput[] };
type RecoveryRequest = { correo: Email }; // respuesta siempre genérica
type ResetPasswordRequest = { token: string; new_password: string };
type ChangePasswordRequest = { current_password: string; new_password: string; revoke_other_sessions: boolean };
type MfaSetupDto = { setup_id: UUID; otpauth_uri: string; qr_svg: string; expires_at: DateTime };
type MfaVerifyRequest = { setup_id: UUID; code: string };
type MfaEnabledDto = { enabled: true; recovery_codes: string[] };
type MfaDisableRequest = { password: string; code: string };
type UserProfilePatch = { nombres?: string; apellidos?: string; correo?: Email; telefono?: Nullable<string>; pais?: string; ciudad?: string; version: number };
type UserPreferencesDto = {
  notificaciones_internas: boolean; notificaciones_correo: boolean;
  recordatorios_tributarios: boolean; notificaciones_contacto: boolean;
  notificaciones_suscripcion: boolean; frecuencia_resumen: "NINGUNA"|"SEMANAL"|"MENSUAL";
  modo_guiado: boolean; version: number;
};
type LegalDocumentDto = { id: UUID; slug: string; title: string; description: string; version: string; effective_at: DateTime; content_url: Url; mandatory: boolean };
type LegalAcceptanceInput = { document_id: UUID; version: string; accepted: true };
type LegalAcceptanceDto = LegalAcceptanceInput & { accepted_at: DateTime; ip_recorded: boolean };
type TutorialDto = { id: UUID; module: string; title: string; description: string; category: string; audience: "EMPRESA"|"COLABORADOR"|"ADMINISTRADOR"|"TODOS"; video_url: Url; thumbnail_url: Nullable<Url>; duration_seconds: number; status: "BORRADOR"|"PUBLICADO"|"OCULTO"; display_order: number; views: number; published_at: Nullable<DateTime>; version: number };
type NotificationDto = { id: UUID; type: string; title: string; message: string; priority: "BAJA"|"NORMAL"|"ALTA"|"URGENTE"; read: boolean; destination_url: Nullable<string>; created_at: DateTime; version: number };
type CollaboratorNotificationPreferenceDto = { category: "NEW_REQUEST"|"APPOINTMENT_REMINDER"|"CANCELLATION_RESCHEDULE"|"NEW_REVIEW"|"PRODUCT_UPDATES"; email_enabled: boolean; frequency: "INMEDIATA"|"DIARIA"|"SEMANAL"|"MENSUAL"|"NINGUNA" };
```

### Archivos y postulaciones

```ts
type FilePurpose = "APPLICATION_CV"|"APPLICATION_CREDENTIAL"|"PROFILE_PHOTO"|"PROFILE_CV"|"PROFILE_CREDENTIAL"|"TUTORIAL_VIDEO"|"TUTORIAL_THUMBNAIL";
type FileUploadInitRequest = { purpose: FilePurpose; file_name: string; content_type: string; size_bytes: number; sha256: string };
type FileUploadDto = { upload_id: UUID; method: "PUT"; upload_url: Url; required_headers: { content_type: string }; expires_at: DateTime; max_size_bytes: number; allowed_content_types: string[] };
type FileCompleteRequest = { sha256: string; size_bytes: number };
type FileRefDto = { file_id: UUID; file_name: string; content_type: string; size_bytes: number; status: "QUARANTINED"|"AVAILABLE"|"REJECTED"; download_url: Nullable<Url>; expires_at: Nullable<DateTime> };
type ProfessionalApplicationCreate = {
  nombres: string; apellidos: string; correo: Email; telefono: string; pais: string; ciudad: string;
  area_especializacion: string; especialidad_principal: string; trabajo_actual: Nullable<string>;
  cv_file_id: UUID; numero_licencia: Nullable<string>; entidad_emisora: Nullable<string>;
  credential_file_id: Nullable<UUID>; como_llego_safe: Nullable<string>; codigo_invitacion: Nullable<string>;
  descripcion_profesional: string; modalidad_atencion: "VIRTUAL"|"PRESENCIAL"|"AMBAS";
  tarifa_referencial: Money; dias_disponibles: (1|2|3|4|5|6|7)[];
  hora_inicio_referencial: Nullable<Time>; hora_fin_referencial: Nullable<Time>;
  acepta_terminos: true; acepta_validacion: true;
};
type ProfessionalApplicationDto = ProfessionalApplicationCreate & { id: UUID; status: "PENDIENTE"|"EN_REVISION"|"APROBADA"|"RECHAZADA"; created_at: DateTime; reviewed_at: Nullable<DateTime>; rejection_reason: Nullable<string>; version: number };
```

### Empresa y finanzas

```ts
type CompanyDto = {
  id: UUID; commercial_name: string; ruc: string; status: string; plan_code: string;
  general: { legal_name: string; incorporation_date: Date; employee_count: number };
  classification: { economic_activity_id: UUID; industry_cluster_id: Nullable<UUID>; corporate_structure_id: Nullable<UUID>; taxpayer_type_id: UUID; tax_regime_id: UUID };
  fiscal: { accounting_required: boolean; withholding_agent: boolean };
  contact: { email: Email; phone: string; website: Nullable<Url> };
  legal_representative: { name: string; national_id: string };
  location: { province: string; city: string; address: string };
  registered_at: DateTime; version: number;
};
type CompanyCreate = {
  commercial_name: string; ruc: string;
  general: CompanyDto["general"];
  classification: { economic_activity_id: UUID; taxpayer_type_id: UUID; tax_regime_id: UUID; corporate_structure_id?: Nullable<UUID> };
  fiscal: CompanyDto["fiscal"];
  contact: CompanyDto["contact"];
  legal_representative: CompanyDto["legal_representative"];
  location: CompanyDto["location"];
};
type CompanyPatch = { commercial_name?: string; general?: CompanyDto["general"]; classification?: { economic_activity_id?: UUID; corporate_structure_id?: Nullable<UUID>; taxpayer_type_id?: UUID; tax_regime_id?: UUID }; fiscal?: CompanyDto["fiscal"]; contact?: CompanyDto["contact"]; legal_representative?: CompanyDto["legal_representative"]; location?: CompanyDto["location"]; version: number };
type CatalogOptionDto = { id: UUID; code: string; label: string };
type TaxRegimeOptionDto = CatalogOptionDto & { valid_taxpayer_type_ids: UUID[] };
type CompanyCatalogsDto = {
  version: string; generated_at: DateTime;
  economic_activities: CatalogOptionDto[]; industry_clusters: CatalogOptionDto[];
  corporate_structures: CatalogOptionDto[]; taxpayer_types: CatalogOptionDto[]; tax_regimes: TaxRegimeOptionDto[];
};
type FinancialAmounts = {
  cash_and_equivalents: DecimalString; accounts_receivable: DecimalString; inventories: DecimalString; other_current_assets: DecimalString; net_fixed_assets: DecimalString; other_noncurrent_assets: DecimalString;
  accounts_payable: DecimalString; short_term_debt: DecimalString; other_current_liabilities: DecimalString; long_term_debt: DecimalString; other_noncurrent_liabilities: DecimalString;
  share_capital: DecimalString; retained_earnings: DecimalString; operating_revenue: DecimalString; other_revenue: DecimalString; cost_of_sales: DecimalString;
  administrative_expenses: DecimalString; selling_expenses: DecimalString; other_operating_expenses: DecimalString; financial_expenses: DecimalString; income_tax: DecimalString;
  operating_cash_flow: DecimalString; investing_cash_flow: DecimalString; financing_cash_flow: DecimalString; period_purchases: DecimalString; capex: DecimalString;
  depreciation: DecimalString; period_employee_count: number; labor_cost: DecimalString; rnd_expense: DecimalString; units_sold: DecimalString;
};
type FinancialRecordDto = FinancialAmounts & { id: UUID; company_id: UUID; period: Date; business_version: number; status: "BORRADOR"|"VIGENTE"|"REEMPLAZADO"; observations: string; created_at: DateTime; updated_at: DateTime; version: number };
type FinancialDraftCreate = FinancialAmounts & { period: Date; observations: string };
type FinancialDraftPatch = Partial<FinancialAmounts> & { observations?: string; version: number };
type FinancialComparisonDto = { company_id: UUID; periods: Date[]; records: FinancialRecordDto[]; series: { period: Date; revenue: Money; expenses: Money; profit: Money }[]; changes: { metric: string; from_period: Date; to_period: Date; absolute: DecimalString; percent: Nullable<DecimalString> }[] };
```

`CompanyCreate` exige actividad económica, tipo de contribuyente y régimen tributario compatibles. Ni create ni patch aceptan `industry_cluster_id`: company deriva/recalcula el cluster en servidor desde la actividad seleccionada y conserva la versión de catálogo usada. `corporate_structure_id` es opcional/nullable porque el alta vigente no lo captura; el servidor solo lo deriva si existe un único default válido para el tipo de contribuyente y, en caso contrario, crea la empresa con onboarding incompleto para completarlo mediante edición posterior. Las cinco colecciones de `CompanyCatalogsDto` contienen solo opciones activas del snapshot `version`; cada régimen declara sus tipos de contribuyente válidos. Provincia y opciones Sí/No siguen siendo presentación local, no catálogos de dominio de esta lectura.

### Indicadores, obligaciones y simulaciones

```ts
type IndicatorDto = { code: string; factor: "LIQUIDEZ"|"SOLVENCIA"|"GESTION"|"RENTABILIDAD"; name: string; unit: "RATIO"|"PORCENTAJE"|"VECES"|"DIAS"; value: DecimalString; traffic_light: "VERDE"|"AMARILLO"|"ROJO"; better_when_higher: boolean; formula_version: string; period: Date };
type FinancialHealthDto = { score: DecimalString; label: "SALUDABLE"|"ESTABLE"|"EN_RIESGO"|"CRITICO"; factors: { factor: IndicatorDto["factor"]; score: DecimalString; weight_ratio: DecimalString }[]; calculated_at: DateTime };
type FinancialHealthConfigDto = { id: UUID; ruleset_version: string; factors: { factor: IndicatorDto["factor"]; weight_ratio: DecimalString; indicators: { indicator_code: string; weight_ratio: DecimalString }[] }[]; thresholds: { label: FinancialHealthDto["label"]; min_inclusive: Nullable<DecimalString> }[]; effective_from: Date; updated_at: DateTime; version: number };
type FinancialHealthConfigPatch = { factors?: FinancialHealthConfigDto["factors"]; thresholds?: FinancialHealthConfigDto["thresholds"]; effective_from?: Date; version: number };
type IndicatorSelectionDto = { codes: string[]; version: number };
type IndicatorComparisonDto = { periods: Date[]; indicators: IndicatorDto[]; deltas: { code: string; from_period: Date; to_period: Date; absolute: DecimalString; percent: Nullable<DecimalString>; favorable: boolean }[]; benchmarks: BenchmarkDto[] };
type ObligationCatalogDto = { code: string; name: string; category: "TRIBUTARIA"|"LABORAL"|"SOCIETARIA"|"MUNICIPAL"; institution: string; periodicity: "MENSUAL"|"BIMESTRAL"|"TRIMESTRAL"|"SEMESTRAL"|"ANUAL"|"EVENTUAL"; form: string; uses_ninth_digit: boolean; allows_estimated_amount: boolean };
type CompanyObligationDto = { id: UUID; company_id: UUID; catalog: ObligationCatalogDto; period: Date; due_date: Date; calculation_base: Nullable<Money>; estimated_amount: Nullable<Money>; completed_at: Nullable<Date>; status: "PENDIENTE"|"PROXIMA"|"VENCIDA"|"CUMPLIDA"|"NO_APLICA"; reminder: { active: boolean; days_before: Nullable<number> }; notes: Nullable<string>; version: number };
type CompleteObligationRequest = { completed_at: Date; amount: Nullable<Money>; notes: Nullable<string>; version: number };
type ReminderRequest = { days_before: number; channels: ("IN_APP"|"EMAIL")[]; version: number };
type ScenarioDto = { code: string; name: string; category: "FINANCIERO"|"TRIBUTARIO"|"LABORAL"|"SOCIETARIO"; description: string; implemented: boolean; variables: ScenarioVariableDto[] };
type ScenarioVariableDto = { code: string; label: string; data_type: "NUMERO"|"PORCENTAJE"|"MONEDA"|"FECHA"|"TEXTO"|"BOOLEANO"; unit: Nullable<string>; min: Nullable<DecimalString>; max: Nullable<DecimalString>; hint: Nullable<string>; default_value: DecimalString|boolean|string; required: boolean };
type SimulationResultDto = { cards: { title: string; value: DecimalString; format: "USD"|"PORCENTAJE"; subtitle: string }[]; series: { month: Date; accumulated_cost: DecimalString; accumulated_revenue: DecimalString; current_profit: DecimalString; projected_profit: DecimalString }[]; risk_level: "BAJO"|"MEDIO"|"ALTO"|"CRITICO"; risk_text: string; recommendations: string[]; assumptions: string[]; limitations: string[] };
type SimulationRunRequest = { scenario_code: string; financial_record_id: UUID; inputs: { code: string; decimal_value?: DecimalString; boolean_value?: boolean; text_value?: string; date_value?: Date }[] };
type SimulationDto = { id: UUID; company_id: UUID; scenario_code: string; run_at: DateTime; inputs: SimulationRunRequest["inputs"]; result: SimulationResultDto; ruleset_version: string };
```

### Marketplace, colaborador y citas

```ts
type SpecialtyDto = { id: UUID; code: string; name: string; category: string; description: Nullable<string>; active: boolean; version: number };
type CollaboratorSpecialtyDto = { specialty_id: UUID; primary: boolean; experience_years: number; active: boolean };
type CollaboratorProfileDto = {
  id: UUID; user: { nombres: string; apellidos: string; correo: Email; telefono: Nullable<string>; pais: string; ciudad: string };
  specialization_area: string; profession: string; current_job: Nullable<string>; license_number: Nullable<string>; issuing_entity: Nullable<string>;
  professional_description: string; service_mode: "VIRTUAL"|"PRESENCIAL"|"AMBAS"; service_country: string; service_city: string; timezone: IanaTimezone;
  reference_rate: Money; experience_years: number; cv_visible: boolean; availability_status: "DISPONIBLE"|"NO_DISPONIBLE";
  marketplace_visible: boolean; status: "ACTIVO"|"SUSPENDIDO"|"INACTIVO"; average_rating: DecimalString; review_count: number;
  photo: Nullable<FileRefDto>; cv: Nullable<FileRefDto>; credential: Nullable<FileRefDto>; specialties: CollaboratorSpecialtyDto[]; version: number;
};
type CollaboratorProfilePatch = { user?: CollaboratorProfileDto["user"]; specialization_area?: string; profession?: string; current_job?: Nullable<string>; license_number?: Nullable<string>; issuing_entity?: Nullable<string>; professional_description?: string; service_mode?: CollaboratorProfileDto["service_mode"]; service_country?: string; service_city?: string; timezone?: IanaTimezone; reference_rate?: Money; experience_years?: number; cv_visible?: boolean; availability_status?: CollaboratorProfileDto["availability_status"]; marketplace_visible?: boolean; photo_file_id?: Nullable<UUID>; cv_file_id?: Nullable<UUID>; credential_file_id?: Nullable<UUID>; version: number };
type MarketplaceCollaboratorSummaryDto = { id: UUID; display_name: string; profession: string; specialization_area: string; photo_url: Nullable<Url> };
type MarketplaceCollaboratorDto = {
  id: UUID; display_name: string; profession: string; specialization_area: string; current_job: Nullable<string>;
  license_number: Nullable<string>; issuing_entity: Nullable<string>; professional_description: string;
  service_mode: "VIRTUAL"|"PRESENCIAL"|"AMBAS"; service_country: string; service_city: string; timezone: IanaTimezone;
  reference_rate: Money; experience_years: number; availability_status: "DISPONIBLE"|"NO_DISPONIBLE";
  average_rating: DecimalString; review_count: number; photo_url: Nullable<Url>; specialties: CollaboratorSpecialtyDto[];
};
type ServiceDto = { id: UUID; collaborator_id: UUID; name: string; description: string; duration_minutes: number; reference_rate: Money; mode: "VIRTUAL"|"PRESENCIAL"; icon_key: string; active: boolean; version: number };
type ServiceSummaryDto = { id: UUID; name: string; description: string; duration_minutes: number; reference_rate: Money; mode: "VIRTUAL"|"PRESENCIAL"; icon_key: string };
type ServiceCreate = { name: string; description: string; duration_minutes: number; reference_rate: Money; mode: "VIRTUAL"|"PRESENCIAL"; icon_key: string };
type AvailabilityBlockDto = { id: UUID; day_of_week: 1|2|3|4|5|6|7; start_time: Time; end_time: Time; mode: "VIRTUAL"|"PRESENCIAL"|"AMBAS"; active: boolean };
type AvailabilityReplace = { timezone: IanaTimezone; blocks: Omit<AvailabilityBlockDto,"id">[]; version: number };
type ReviewDto = { id: UUID; collaborator_id: UUID; company_display_name: string; rating: 1|2|3|4|5; comment: string; published_at: DateTime; status: "PUBLICADA"|"OCULTA" };
type ContactRequestBase = { id: UUID; company_id: UUID; collaborator_id: UUID; service_id: UUID; preferred_date: Date; preferred_time: Time; description: string; status: "PENDIENTE_PAGO"|"PAGADA"|"ENVIADA"|"ACEPTADA"|"RECHAZADA"|"CONTACTO_LIBERADO"|"FINALIZADA"; response_at: Nullable<DateTime>; rejection_reason: Nullable<string>; contact_released_at: Nullable<DateTime>; created_at: DateTime; version: number };
type RequestingCompanySummaryDto = { id: UUID; commercial_name: string; initials: string; legal_name: string; ruc: string; responsible_name: string; economic_activity_label: string; city: string; province: string };
type ReleasedContactDto = { email: Email; phone: Nullable<string> };
type CompanyContactRequestDto = ContactRequestBase & { collaborator: MarketplaceCollaboratorSummaryDto; service: ServiceSummaryDto; released_contact: Nullable<ReleasedContactDto> };
type CollaboratorContactRequestDto = ContactRequestBase & { company: RequestingCompanySummaryDto; service: ServiceSummaryDto; released_contact: Nullable<ReleasedContactDto> };
type ContactRequestCreate = { collaborator_id: UUID; service_id: UUID; preferred_date: Date; preferred_time: Time; description: string };
type AppointmentDto = { id: UUID; contact_request_id: UUID; collaborator_id: UUID; company_id: UUID; starts_at: DateTime; ends_at: DateTime; mode: "VIRTUAL"|"PRESENCIAL"; status: "PROGRAMADA"|"CONFIRMADA"|"COMPLETADA"|"CANCELADA"; meeting_url: Nullable<Url>; location: Nullable<string>; cancellation_reason: Nullable<string>; created_at: DateTime; version: number };
type CollaboratorAppointmentDto = AppointmentDto & { company: RequestingCompanySummaryDto; service: ServiceSummaryDto; released_contact: Nullable<ReleasedContactDto> };
```

`CollaboratorProfileDto` es la proyección privada de perfil propio o de administración expresamente autorizada: contiene correo, teléfono y referencias de CV/credencial y nunca es una respuesta empresarial de marketplace. `MarketplaceCollaboratorDto` y su summary son proyecciones públicas sin correo, teléfono, CV, credencial ni metadata de esos archivos. `CompanyContactRequestDto` y `CollaboratorContactRequestDto` se construyen por actor; no se obtiene ninguna de ellas anulando campos de un DTO privado. En ambas, `released_contact` es siempre `null` antes de la transición autorizada y el servidor solo lo completa para el actor permitido después de validar estado, alcance y `GATE-MARKETPLACE-PAGO`.

### Planes, pagos, dashboards y administración

```ts
type PlanDto = { id: UUID; code: string; name: string; description: string; monthly_price: Money; trial_days: number; support_level: string; default_auto_renew: boolean; display_order: number; active: boolean; modules: string[]; limits: { code: string; value: Nullable<number>; unlimited: boolean }[]; version: number };
type SubscriptionDto = { id: UUID; company_id: UUID; plan: PlanDto; status: "TRIAL"|"ACTIVE"|"PAST_DUE"|"CANCELED"|"ENDED"; period_start: Date; period_end: Date; auto_renew: boolean; cancellation_reason: Nullable<string>; scheduled_plan_code: Nullable<string>; version: number };
type PaymentMethodDto = { id: UUID; brand: "VISA"|"MASTERCARD"|"OTHER"; type: "CREDIT_CARD"|"DEBIT_CARD"; last_four: string; expiry_month: number; expiry_year: number; default: boolean; status: "ACTIVE"; version: number };
type PaymentMethodTokenCreate = { provider_token: string; expiry_month: number; expiry_year: number };
type SubscriptionPaymentDto = { id: UUID; date: Date; amount: Money; status: "PAID"|"REJECTED"; provider: string; reference: string; invoice_url: Nullable<Url>; message: Nullable<string>; plan_name: string; created_at: DateTime };
type CompanyDashboardDto = { company: CompanyDto; period: Date; kpis: { code: string; title: string; value: DecimalString|string; unit: string; subtitle: string; tone: "POSITIVO"|"ATENCION"|"CRITICO"|"NEUTRO" }[]; financial_series: { period: Date; revenue: Money; expenses: Money; profit: Money }[]; main_indicators: IndicatorDto[]; health: Nullable<FinancialHealthDto>; upcoming_obligations: CompanyObligationDto[]; unread_notifications: number; alerts: NotificationDto[]; generated_at: DateTime };
type CollaboratorDashboardDto = { profile: CollaboratorProfileDto; pending_requests: number; acceptance_rate_percent: DecimalString; upcoming_appointments: CollaboratorAppointmentDto[]; recent_request: Nullable<CollaboratorContactRequestDto>; monthly_performance: { month: Date; requests: number; accepted: number; completed: number; revenue: Money }[]; unread_notifications: number; generated_at: DateTime };
type AdminDashboardDto = { metrics: { code: string; label: string; value: DecimalString|number; delta_percent: Nullable<DecimalString>; note: string }[]; monthly: { month: Date; registrations: number; subscriptions: number }[]; recent_activity: AuditDto[]; open_incidents: number; open_security_alerts: number; generated_at: DateTime };
type AdminUserProjectionDto = AuthUserDto & { status: "ACTIVO"|"SUSPENDIDO"|"BLOQUEADO"; last_access_at: Nullable<DateTime>; created_at: DateTime; companies: { id: UUID; legal_name: string; status: string; plan_code: string }[]; collaborator: Nullable<{ id: UUID; status: string; visible_marketplace: boolean }> ; version: number };
type AdminUserStatusDto = { id: UUID; status: "ACTIVO"|"SUSPENDIDO"|"BLOQUEADO"; version: number };
type AdminCompanyStatusDto = { id: UUID; status: string; version: number };
type AdminCollaboratorStatusDto = { id: UUID; status: string; version: number };
type ProfessionalApplicationStatusDto = { id: UUID; status: "PENDIENTE"|"EN_REVISION"|"APROBADA"|"RECHAZADA"; version: number };
type ProfessionalApplicationApprovalStatusDto = { application: ProfessionalApplicationStatusDto; user: AdminUserStatusDto; collaborator: AdminCollaboratorStatusDto };
type AdminPrivateIdentityDto = { id: UUID; nombres: string; apellidos: string; correo: Email; telefono: Nullable<string>; pais: string; ciudad: string; status: string; last_access_at: Nullable<DateTime> };
type AdminResponsibleListSummaryDto = { display_name: string };
type AdminCompanyListItemDto = { id: UUID; commercial_name: string; legal_name: string; ruc: string; city: string; business_contact_email: Nullable<Email>; responsible: AdminResponsibleListSummaryDto; plan_code: string; subscription_status: string; status: string; registered_at: DateTime };
type AdminCompanyDetailDto = {
  company: { id: UUID; commercial_name: string; legal_name: string; ruc: string; general: { incorporation_date: Date; employee_count: number }; business_contact: CompanyDto["contact"]; legal_representative: CompanyDto["legal_representative"]; location: CompanyDto["location"]; onboarding_profile: { business_line: string /* giro_negocio */; company_size: string /* tamano_empresa */; business_stage: string /* etapa_negocio */; declares_taxes: boolean /* declara_impuestos */; primary_objective: string /* objetivo_principal */; financial_goal: string /* meta_financiera */ }; status: string; registered_at: DateTime };
  responsible_identity: AdminPrivateIdentityDto;
  classification: { economic_activity: CatalogOptionDto; industry_cluster: Nullable<CatalogOptionDto>; corporate_structure: Nullable<CatalogOptionDto>; taxpayer_type: CatalogOptionDto; tax_regime: TaxRegimeOptionDto };
  fiscal: CompanyDto["fiscal"];
  subscription: Nullable<SubscriptionDto>; activity: { simulations_used: number; marketplace_contacts: number; last_financial_upload_at: Nullable<DateTime> }; recent_activity: { code: string; summary: string; occurred_at: DateTime }[]; version: number;
};
type AdminSpecialtyListSummaryDto = { id: UUID; code: string; label: string };
type AdminCollaboratorListItemDto = { id: UUID; display_name: string; profession: string; specialization_area: string; service_mode: "VIRTUAL"|"PRESENCIAL"|"AMBAS"; reference_rate: Money; availability_status: "DISPONIBLE"|"NO_DISPONIBLE"; specialties: AdminSpecialtyListSummaryDto[]; average_rating: DecimalString; review_count: number; status: string; registered_at: DateTime };
type AdminCollaboratorDetailDto = { profile: CollaboratorProfileDto; approved_at: Nullable<DateTime>; services: ServiceDto[]; schedules: AvailabilityBlockDto[]; metrics: { contact_count: number; completed_appointments: number; average_rating: DecimalString; review_count: number }; recent_reviews: ReviewDto[]; recent_activity: { code: string; summary: string; occurred_at: DateTime }[]; version: number };
type CommunicationDto = { id: UUID; title: string; type: string; audience: string; status: "BORRADOR"|"PROGRAMADA"|"ACTIVA"; scheduled_at: Nullable<DateTime>; description: string; channels: ("IN_APP"|"EMAIL")[]; updated_at: DateTime; version: number };
type EmailTemplateDto = { id: UUID; name: string; type: string; channel: "EMAIL"|"SISTEMA"|"WEB"; event: string; subject: string; status: "BORRADOR"|"ACTIVA"|"INACTIVA"; body: string; updated_at: DateTime; version: number };
type CommunicationCreate = Omit<CommunicationDto,"id"|"updated_at"|"version">;
type EmailTemplateCreate = Omit<EmailTemplateDto,"id"|"updated_at"|"version">;
type IncidentDto = { id: UUID; code: string; error_code: Nullable<string>; title: string; description: string; module: string; status: "ABIERTA"|"REVISADA"|"RESUELTA"; priority: string; assignee: Nullable<string>; source_user: Nullable<string>; created_at: DateTime; updated_at: DateTime; resolved_at: Nullable<DateTime>; version: number };
type SecurityAlertDto = { id: UUID; type: string; title: string; description: string; severity: string; status: "ABIERTA"|"REVISADA"|"RESUELTA"; account: Nullable<string>; ip_address: string; location: Nullable<string>; created_at: DateTime; version: number };
type LogDto = { id: UUID; user_id: Nullable<UUID>; user_email: Nullable<Email>; ip_address: string; action: string; module: string; created_at: DateTime; result: string };
type AuditDto = { id: UUID; actor_user_id: Nullable<UUID>; module: string; resource_type: string; resource_id: string; action: string; previous_values: Nullable<{ field: string; value: JsonValue }[]>; new_values: Nullable<{ field: string; value: JsonValue }[]>; created_at: DateTime; request_id: string };
type JsonValue = null|boolean|number|string|JsonValue[]|{[key:string]:JsonValue};
type CreateOf<T> = Omit<T,"id"|"version"|"created_at"|"updated_at">;
type PatchOf<T> = Partial<CreateOf<T>> & { version: number };
type SimpleCreateOf<T> = Omit<T,"id"|"version">;
type SimplePatchOf<T> = Partial<SimpleCreateOf<T>> & { version: number };
type ServiceMode = "VIRTUAL"|"PRESENCIAL";
type TutorialStatus = "BORRADOR"|"PUBLICADO"|"OCULTO";
type IncidentStatus = "ABIERTA"|"REVISADA"|"RESUELTA";
type PlatformSettingsDto = { platform_name: string; language: string; timezone: IanaTimezone; logo_mode: string; security: { strong_passwords: boolean; admin_mfa_required: boolean; session_minutes: number; max_failed_attempts: number }; notifications: { smtp_server: string; sender: Email; reminders_enabled: boolean }; public_system_status: { component: string; status: "UNKNOWN"|"OPERATIONAL"|"DEGRADED"|"OUTAGE"; measured_at: Nullable<DateTime> }[]; version: number };
```

Las listas administrativas de empresas y colaboradores son endpoints paginados y PII-free. `AdminCompanyListItemDto.responsible` solo expone el nombre visible; `business_contact_email` procede exclusivamente del contacto empresarial declarado por la compañía, nunca de identity. `AdminCollaboratorListItemDto` contiene las seis dimensiones exportadas por la pantalla (profesión, área, modalidad, tarifa, disponibilidad y estado), todas las especialidades y sus métricas visibles, sin correo, teléfono, ubicación privada, documentos ni `AdminPrivateIdentityDto`; `search` opera sobre los campos devueltos, no necesita revelar PII. Los detalles son proyecciones privadas: requieren el permiso privado del módulo propietario más `identity.users.private.read` cuando incorporan identidad, y toda lectura se audita. En `AdminCompanyDetailDto`, `fiscal.accounting_required` representa obligación de llevar contabilidad y es independiente de `company.onboarding_profile.declares_taxes`; el drawer necesita ambos valores. `AdminCompanyDetailDto.recent_activity` tiene máximo 20 elementos; `AdminCollaboratorDetailDto` limita servicios y horarios a 50 cada uno y reseñas/actividad reciente a 20 cada uno. Si una colección supera esos límites, una pantalla futura deberá justificar su propia lectura paginada; el detalle actual no devuelve colecciones ilimitadas.

### DTOs administrativos de catálogos y reglas

Todos incluyen `id: UUID`, `version: number`, `created_at: DateTime`, `updated_at: DateTime`. Los comandos de creación omiten esos cuatro campos; actualización incluye los campos editables y `version`.

```ts
type BaseCatalogDto = { id: UUID; code: string; name: string; description: string; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type IndustryClusterDto = BaseCatalogDto;
type EconomicActivityDto = { id: UUID; ciiu_code: string; name: string; description: string; sector: string; category: string; default_cluster_id: Nullable<UUID>; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type CorporateStructureDto = BaseCatalogDto & { person_type: "NATURAL"|"JURIDICA" };
type TaxpayerTypeDto = BaseCatalogDto & { person_type: "NATURAL"|"JURIDICA"; valid_tax_regime_ids: UUID[]; vat_periodicity: "NO_APLICA"|"MENSUAL"|"SEMESTRAL"|"ANUAL"; accounting_required: boolean; files_vat: boolean; files_income_tax: boolean; issues_invoice: boolean; withholding_agent: boolean; special_taxpayer: boolean; large_taxpayer: boolean };
type LegalNormDto = { id: UUID; name: string; type: string; institution: string; number: Nullable<string>; source_url: Nullable<Url>; publication_date: Nullable<Date>; effective_date: Nullable<Date>; status: "VIGENTE"|"DEROGADA"|"BORRADOR"; version: number; created_at: DateTime; updated_at: DateTime };
type ObligationDefinitionDto = ObligationCatalogDto & { description: string; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type ObligationRuleDto = { id: UUID; obligation_id: UUID; legal_norm_id: Nullable<UUID>; name: string; description: string; taxpayer_type_id: Nullable<UUID>; corporate_structure_id: Nullable<UUID>; economic_activity_id: Nullable<UUID>; cluster_id: Nullable<UUID>; company_size: Nullable<"MICRO"|"PEQUENA"|"MEDIANA"|"GRANDE">; ninth_digit_from: Nullable<number>; ninth_digit_to: Nullable<number>; requires_accounting: boolean; requires_tax_filing: boolean; date_formula: string; date_formula_validated: boolean; amount_formula: string; amount_formula_validated: boolean; priority: number; valid_from: Date; valid_to: Nullable<Date>; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type NormativeParameterDto = { id: UUID; code: string; name: string; category: "TRIBUTARIO"|"LABORAL"|"SOCIETARIO"|"MUNICIPAL"; value_type: "NUMERO"|"PORCENTAJE"|"MONTO"|"TEXTO"|"TABLA"; decimal_value: Nullable<DecimalString>; text_value: Nullable<string>; table_value: Nullable<{ key: string; value: DecimalString|string }[]>; unit: Nullable<string>; legal_norm_id: Nullable<UUID>; source: string; description: string; valid_from: Date; valid_to: Nullable<Date>; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type FinancialConceptDto = { id: UUID; code: string; name: string; description: string; block: string; data_type: "NUMERICO"|"MONEDA"|"TEXTO"|"PORCENTAJE"|"ENTERO"; unit: string; universal: boolean; required: boolean; display_order: number; validation_rule: Nullable<{ operator: string; operand: DecimalString|string }>; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type ClusterConceptDto = { id: UUID; cluster_id: UUID; financial_concept_id: UUID; required: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type DerivedMagnitudeDto = { id: UUID; code: string; name: string; description: string; cluster_id: Nullable<UUID>; expression: string; formula_version: string; formula_validated: boolean; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type IndicatorDefinitionDto = { id: UUID; code: string; name: string; description: string; formula: string; formula_validated: boolean; formula_version: string; unit: string; factor: IndicatorDto["factor"]; phase: string; interpretation: string; source: string; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type ClusterIndicatorDto = { id: UUID; cluster_id: UUID; indicator_id: UUID; primary: boolean; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type BenchmarkDto = { id: UUID; cluster_id: UUID; indicator_id: UUID; company_size_band: string; reference_period: Date; p10: DecimalString; p25: DecimalString; p50: DecimalString; p75: DecimalString; p90: DecimalString; sample_size: number; source: string; valid_from: Date; valid_to: Nullable<Date>; active: boolean; version: number; created_at: DateTime; updated_at: DateTime };
type ScenarioDefinitionDto = { id: UUID; code: string; name: string; category: ScenarioDto["category"]; description: string; active: boolean; variables: ScenarioVariableDefinitionDto[]; results: ScenarioResultDefinitionDto[]; version: number; created_at: DateTime; updated_at: DateTime };
type ScenarioVariableDefinitionDto = { id: UUID; scenario_id: UUID; code: string; name: string; data_type: ScenarioVariableDto["data_type"]; unit: Nullable<string>; description: string; min: Nullable<DecimalString>; max: Nullable<DecimalString>; display_order: number; required: boolean; active: boolean; version: number };
type ScenarioResultDefinitionDto = { id: UUID; scenario_id: UUID; code: string; name: string; result_type: "NUMERO"|"MONEDA"|"PORCENTAJE"|"TEXTO"; unit: Nullable<string>; description: string; formula: string; formula_validated: boolean; display_order: number; active: boolean; version: number };
type ObligationRuleWrite = Omit<CreateOf<ObligationRuleDto>,"date_formula_validated"|"amount_formula_validated">;
type DerivedMagnitudeWrite = Omit<CreateOf<DerivedMagnitudeDto>,"formula_validated">;
type IndicatorDefinitionWrite = Omit<CreateOf<IndicatorDefinitionDto>,"formula_validated">;
type ScenarioVariableCreate = Omit<ScenarioVariableDefinitionDto,"id"|"scenario_id"|"version">;
type ScenarioResultWrite = Omit<ScenarioResultDefinitionDto,"id"|"scenario_id"|"version"|"formula_validated">;
```

`DerivedMagnitudeDto`, `IndicatorDefinitionDto`, `ClusterIndicatorDto` y `BenchmarkDto` pertenecen a finance. `FinancialHealthConfigDto`, `ScenarioDefinitionDto`, variables y resultados pertenecen a diagnostics; reglas/expresiones de obligaciones permanecen en tax. La configuración de salud referencia códigos publicados por finance sin escribir sus tablas: los pesos de factores suman 1, los pesos de indicadores dentro de cada factor suman 1, y cada código es único y pertenece al factor declarado. Los thresholds incluyen cada label una vez, se ordenan de mayor a menor, tienen límites no-null estrictamente decrecientes dentro de 0..100 y exactamente un `min_inclusive:null` final como fallback. Para un score, diagnostics toma el primer threshold no-null cuyo `score >= min_inclusive`; si ninguno coincide, usa el fallback final. Así `80/60/40/null` cubre todo el dominio sin huecos ni solapes. No usa parser porque no contiene fórmulas. Los tres módulos pueden usar el mismo puerto/parser seguro solo cuando existe una expresión real, pero cada endpoint valida y versiona identificadores, unidades y reglas dentro del módulo propietario.

## Inventario de endpoints

El inventario contiene 195 operaciones. En las tablas, `Response` expresa el tipo de `data`; las listas incluyen además `PaginationMeta`. `Auth/permiso/alcance` en errores significa los códigos `401/403/404` definidos arriba. `If-Match` e `Idempotency-Key` se aplican donde lo exigen las convenciones aunque se repitan en Request.

### Público e identidad

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/plans` | Público | Ninguno | Catálogo público de planes activos y comparativa. | Query `page,page_size,search,sort=display_order`; filtros `active=true`. | `PlanDto[]` + `PaginationMeta`. | `422`, `429`. | `/`, `/planes`. |
| GET | `/api/v1/legal-documents` | Público | Ninguno | Versiones legales vigentes. | Query `slug?,mandatory?,page,page_size,sort=-effective_at`. | `LegalDocumentDto[]` + `PaginationMeta`. | `422`, `429`. | `/terminos`, `/privacidad`, `/signup`, `/postulacion`. |
| GET | `/api/v1/legal-documents/{document_id}` | Público | Ninguno | Metadata de una versión legal. | Path `document_id: UUID`. | `LegalDocumentDto`. | `404`, `429`. | `/terminos`, `/privacidad`. |
| POST | `/api/v1/auth/login` | Público | Ninguno | Valida credenciales, crea sesión o challenge MFA. | Body `LoginRequest`. | `LoginResult`; `Set-Cookie` si termina autenticación. | `401 INVALID_CREDENTIALS`, `429`; respuesta anti-enumeración. | `/login`. |
| POST | `/api/v1/auth/mfa/challenges/{challenge_id}/verify` | Público con challenge | Ninguno | Completa login MFA y rota sesión. | Path UUID; body `{code:string}`. | `AuthUserDto`; `Set-Cookie`. | `401`, `409`, `410 CHALLENGE_EXPIRED`, `429`. | Paso MFA posterior a `/login` (pantalla pendiente). |
| POST | `/api/v1/auth/logout` | Cualquier autenticado | Ninguno | Revoca sesión actual y expira cookie. | Header CSRF; body vacío. | `{logged_out:true}`. | `401`, `403 CSRF_FAILED`. | Menú de cuenta de todo `/app`. |
| GET | `/api/v1/auth/me` | Cualquier autenticado | Ninguno | Sesión, rol, permisos y empresa activa. | Sin body. | `AuthUserDto`. | `401`. | Guards, layout y todas las pantallas `/app`. |
| POST | `/api/v1/auth/register` | Público | Ninguno | Crea cuenta de empresa con aceptaciones legales. | `Idempotency-Key`; body `SignupRequest`. | `AuthUserDto` (`201`); verificación de correo puede quedar pendiente. | `409 DUPLICATE_RESOURCE`, `422`, `429`. | `/signup`. |
| POST | `/api/v1/auth/recovery-requests` | Público | Ninguno | Solicita recuperación sin revelar existencia. | Body `RecoveryRequest`. | `{accepted:true}` (`202`) siempre. | `422`, `429`; no `404`. | `/recuperar`. |
| POST | `/api/v1/auth/password-resets` | Público | Ninguno | Consume token de un uso y revoca sesiones según política. | Body `ResetPasswordRequest`. | `{password_reset:true;sessions_revoked:boolean}`. | `409 STATE_CONFLICT`, `422`, `429`. | Pantalla de reset enlazada desde correo (pendiente en frontend). |
| PATCH | `/api/v1/users/me/password` | Cualquier autenticado | Ninguno | Cambia contraseña con autenticación reciente. | Body `ChangePasswordRequest`. | `{changed_at:DateTime;sessions_revoked:number}`. | Auth, `403 RECENT_AUTH_REQUIRED`, `422`, `429`. | `/app/configuracion`. |
| POST | `/api/v1/users/me/mfa/setup` | Cualquier autenticado | Ninguno | Inicia enrolamiento TOTP sin habilitarlo. | Body `{password:string}`. | `MfaSetupDto` (`201`). | Auth, `403 RECENT_AUTH_REQUIRED`, `409`, `429`. | `/app/configuracion`; `/app/configuracion` colaborador. |
| POST | `/api/v1/users/me/mfa/verify` | Cualquier autenticado | Ninguno | Verifica setup, activa MFA y entrega códigos una sola vez. | Body `MfaVerifyRequest`. | `MfaEnabledDto`. | Auth, `409`, `422`, `429`. | Configuración MFA (flujo UI pendiente). |
| DELETE | `/api/v1/users/me/mfa` | Cualquier autenticado | Ninguno | Desactiva MFA con reautenticación. | Body `MfaDisableRequest`; CSRF. | `204`. | Auth, `403 RECENT_AUTH_REQUIRED`, `409`, `429`. | Configuración MFA. |
| GET | `/api/v1/users/me/profile` | Cualquier autenticado | Ninguno | Perfil de cuenta del actor. | Sin body. | `AuthUserDto`. | `401`. | `/app/configuracion/cuenta`, perfiles, topbar y configuración admin. |
| PATCH | `/api/v1/users/me/profile` | Cualquier autenticado | Ninguno | Actualiza datos de cuenta; correo requiere reverificación. | `If-Match`; body `UserProfilePatch`. | `AuthUserDto`. | Auth, `403 RECENT_AUTH_REQUIRED` para cambios sensibles, `409 DUPLICATE_RESOURCE`, `412`, `422`. | `/app/configuracion/cuenta`; editor colaborador; cuenta admin. |
| DELETE | `/api/v1/users/me` | EMPRESA, COLABORADOR | Ninguno | Solicita desactivación/borrado según retención; no borra registros regulados. | Body `{confirmation:"ELIMINAR";reason:Nullable<string>;version:number}`; autenticación reciente. | `{status:"DEACTIVATION_SCHEDULED";effective_at:DateTime}` (`202`). | Auth, `403 RECENT_AUTH_REQUIRED`, `409`, `412`, `422`. | Modales de eliminar cuenta en configuración. |
| GET | `/api/v1/users/me/preferences` | EMPRESA | Ninguno | Preferencias generales persistidas. | Sin body. | `UserPreferencesDto`. | Auth. | `/app/configuracion`. |
| PUT | `/api/v1/users/me/preferences` | EMPRESA | Ninguno | Reemplaza preferencias generales. | `If-Match`; body `UserPreferencesDto`. | `UserPreferencesDto`. | Auth, `412`, `422`. | `/app/configuracion`. |
| GET | `/api/v1/users/me/legal-acceptances` | Cualquier autenticado | Ninguno | Aceptaciones trazables del actor. | Query `page,page_size,sort=-accepted_at`. | `LegalAcceptanceDto[]` + `PaginationMeta`. | Auth, `422`. | Configuración / documentos legales. |
| POST | `/api/v1/users/me/legal-acceptances` | Cualquier autenticado | Ninguno | Registra aceptación de versión vigente. | Body `LegalAcceptanceInput`. | `LegalAcceptanceDto` (`201`). | Auth, `404`, `409`, `422`. | Configuración / actualización legal. |
| POST | `/api/v1/file-uploads` | Público o autenticado según purpose | Según propósito | Obtiene URL firmada y límites de propósito. | Body `FileUploadInitRequest`. | `FileUploadDto` (`201`). | `403`, `413`, `415`, `422`, `429`. | `/postulacion`, `/app/perfil/editar`, admin tutoriales. |
| POST | `/api/v1/file-uploads/{upload_id}/complete` | Dueño del upload | Según propósito | Confirma objeto; inicia cuarentena/antivirus. | Path UUID; body `FileCompleteRequest`. | `FileRefDto` (`202`). | `403`, `404`, `409`, `413`, `415`, `422`. | Mismas pantallas de archivo. |
| GET | `/api/v1/files/{file_id}` | Actor autorizado | Según recurso dueño | Devuelve metadata y URL firmada corta solo si disponible. | Path UUID. | `FileRefDto`. | Auth/permiso/alcance, `409` si cuarentena. | CV/credencial/foto/tutorial autorizados. |
| POST | `/api/v1/professional-applications` | Público | Ninguno | Envía postulación profesional con archivos ya confirmados. | `Idempotency-Key`; body `ProfessionalApplicationCreate`. | `ProfessionalApplicationDto` (`201`). | `409`, `422`, `429`, `503`; aplica GATE-ARCHIVOS. | `/postulacion`. |
| POST | `/api/v1/contact-submissions` | Público | Ninguno | Envío de contacto, solo si se aprueba GATE-CONTACTO. | `Idempotency-Key`; body `ContactSubmissionCreate` definido en GATE-CONTACTO. | `ContactSubmissionReceipt` (`202`) definido en GATE-CONTACTO. | `404 CONTRACT_GATE_CLOSED`, `422`, `429`, `503`. | `/contacto`. |

### Empresa y contexto activo

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/company-catalogs` | EMPRESA autenticado | `company.catalogs.read` | Agregador de opciones activas y versionadas para onboarding/edición: actividad económica, cluster industrial, estructura societaria, tipo de contribuyente y régimen tributario con sus relaciones válidas. No lleva `company_id` porque se consume antes de crear la primera empresa; tampoco expone escritura ni superficies admin. | Sin body. | `CompanyCatalogsDto`. | Auth/permiso. | `/app/empresa/registrar`, `/app/empresa/editar`; sustituye únicamente opciones de actividad, régimen y contribuyente de `empresa-form-options.ts`. |
| GET | `/api/v1/companies` | EMPRESA | `company.read` | Empresas accesibles por el actor. | Query `page,page_size,search,sort=commercial_name`; filtros `status?,plan_code?`. | `CompanyDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Switcher, `/app/empresa`, dashboard. |
| POST | `/api/v1/companies` | EMPRESA | `company.create` | Registra empresa y membresía inicial; valida tipo/régimen/actividad, deriva cluster y permite estructura omitida para onboarding incompleto. | `Idempotency-Key`; body `CompanyCreate` sin `industry_cluster_id`; `corporate_structure_id` opcional/nullable. | `CompanyDto` (`201`). | Auth/permiso, `403 ENTITLEMENT_REQUIRED`, `409` RUC, `422` relación de catálogo inválida. | `/app/empresa/registrar`. |
| GET | `/api/v1/companies/{company_id}` | EMPRESA | `company.read` + membresía | Detalle de empresa explícita. | Path UUID. | `CompanyDto`. | Auth/permiso/alcance. | `/app/empresa`, `/app/empresa/editar`. |
| PATCH | `/api/v1/companies/{company_id}` | EMPRESA | `company.update` + membresía | Actualiza perfil; campos fiscales sensibles pueden requerir revisión. | `If-Match`; body `CompanyPatch`. | `CompanyDto`. | Auth/permiso/alcance, `409`, `412`, `422`. | `/app/empresa/editar`. |
| PUT | `/api/v1/users/me/active-company` | EMPRESA | `company.read` + membresía | Persiste contexto preferido, sin reemplazar `company_id` de cada operación. | Body `{company_id:UUID}`. | `{active_company_id:UUID}`. | Auth/permiso/alcance. | Switcher de empresa. |
| GET | `/api/v1/companies/{company_id}/dashboard` | EMPRESA | `dashboard.read` + membresía | Agregador coherente del dashboard en un corte temporal. | Query `period?:Date`. | `CompanyDashboardDto`. | Auth/permiso/alcance, `422`. | `/app/dashboard`. |

### Registros financieros

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/companies/{company_id}/finance/records` | EMPRESA | `finance.read` + membresía | Lista períodos, borradores y versiones. | Query `page,page_size,search,sort=-period,-business_version`; filtros `period_from?,period_to?,status?`. | `FinancialRecordDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `422`. | `/app/financiero`. |
| POST | `/api/v1/companies/{company_id}/finance/drafts` | EMPRESA | `finance.write` + membresía | Crea borrador financiero. | `Idempotency-Key`; body `FinancialDraftCreate`. | `FinancialRecordDto` (`201`). | Auth/permiso/alcance, entitlement, `409`, `422`; GATE-FINANZAS. | `/app/financiero/nuevo`. |
| GET | `/api/v1/companies/{company_id}/finance/records/{record_id}` | EMPRESA | `finance.read` + membresía | Detalle y versión concreta. | Paths UUID. | `FinancialRecordDto`. | Auth/permiso/alcance. | `/app/financiero/:id`, `/editar`. |
| PATCH | `/api/v1/companies/{company_id}/finance/drafts/{record_id}` | EMPRESA | `finance.write` + membresía | Modifica solo borrador. | `If-Match`; body `FinancialDraftPatch`. | `FinancialRecordDto`. | Auth/permiso/alcance, `409 STATE_CONFLICT`, `412`, `422`; GATE-FINANZAS. | `/app/financiero/:id/editar`. |
| POST | `/api/v1/companies/{company_id}/finance/drafts/{record_id}/publish` | EMPRESA | `finance.publish` + membresía | Publica/reemplaza atómicamente solo tras cerrar GATE-FINANZAS. | `Idempotency-Key`, `If-Match`; body `{version:number;acknowledge_warnings:string[]}`. | `FinancialRecordDto`. | Auth/permiso/alcance, `409`, `412`, `422 BUSINESS_RULE_VIOLATION`. | Final del wizard y detalle financiero. |
| GET | `/api/v1/companies/{company_id}/finance/comparison` | EMPRESA | `finance.read` + membresía | Comparación server-side de 2..12 períodos/versiones. | Query repetible `record_id:UUID` (2..12). | `FinancialComparisonDto`. | Auth/permiso/alcance, `422`. | `/app/financiero/comparar`. |

### Indicadores financieros y diagnóstico

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/companies/{company_id}/indicators` | EMPRESA | `finance.indicators.read` + membresía | Resultados financieros de un registro/período; finance es propietario y diagnostics puede consumirlos por interfaz versionada. | Query `record_id:UUID`, `factor?`, `page,page_size,search,sort=factor,name`. | `IndicatorDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `404`, `422`. | `/app/indicadores`, `/todos`. |
| GET | `/api/v1/companies/{company_id}/indicators/health` | EMPRESA | `diagnostics.read` + membresía | Salud financiera reproducible. | Query `record_id:UUID`. | `FinancialHealthDto`. | Auth/permiso/alcance, `404`, `422`. | `/app/indicadores`, dashboard. |
| GET | `/api/v1/companies/{company_id}/indicators/selection` | EMPRESA | `finance.indicators.read` + membresía | Indicadores financieros principales elegidos. | Sin body. | `IndicatorSelectionDto`. | Auth/permiso/alcance. | `/app/indicadores/principales`. |
| PUT | `/api/v1/companies/{company_id}/indicators/selection` | EMPRESA | `finance.indicators.configure` + membresía | Reemplaza selección validada contra catálogo financiero/plan. | `If-Match`; body `IndicatorSelectionDto`. | `IndicatorSelectionDto`. | Auth/permiso/alcance, entitlement, `412`, `422`. | `/app/indicadores/principales`. |
| GET | `/api/v1/companies/{company_id}/indicators/comparison` | EMPRESA | `finance.indicators.read` + membresía | Compara indicadores y benchmarks financieros versionados. | Query repetible `record_id:UUID` (2..12), `code?`, `factor?`. | `IndicatorComparisonDto`. | Auth/permiso/alcance, `422`. | `/app/indicadores/comparar`. |

### Obligaciones y alertas

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/companies/{company_id}/obligations` | EMPRESA | `tax.read` + membresía | Calendario/tabla derivada con reloj servidor. | Query `page,page_size,search,sort=due_date`; filtros `category?,status?,period_from?,period_to?,due_from?,due_to?`. | `CompanyObligationDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `422`. | `/app/obligaciones`, dashboard. |
| GET | `/api/v1/companies/{company_id}/obligations/{obligation_id}` | EMPRESA | `tax.read` + membresía | Detalle, cálculo y recordatorio. | Paths UUID. | `CompanyObligationDto`. | Auth/permiso/alcance. | `/app/obligaciones/:id`. |
| POST | `/api/v1/companies/{company_id}/obligations/{obligation_id}/complete` | EMPRESA | `tax.complete` + membresía | Marca cumplimiento y ajusta recordatorio en transacción. | `Idempotency-Key`, `If-Match`; body `CompleteObligationRequest`. | `CompanyObligationDto`. | Auth/permiso/alcance, `409`, `412`, `422`. | Detalle de obligación. |
| PUT | `/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder` | EMPRESA | `tax.reminder.manage` + membresía | Activa/configura recordatorio. | `If-Match`; body `ReminderRequest`. | `CompanyObligationDto`. | Auth/permiso/alcance, `409`, `412`, `422`. | Configurar recordatorio. |
| DELETE | `/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder` | EMPRESA | `tax.reminder.manage` + membresía | Desactiva recordatorio. | `If-Match`; body `{version:number}`. | `204`. | Auth/permiso/alcance, `409`, `412`. | Desactivar recordatorio. |
| GET | `/api/v1/companies/{company_id}/notifications/alerts` | EMPRESA | `notifications.read` + membresía | Alertas empresariales priorizadas. | Query `page,page_size,search,sort=-created_at`; filtros `type?,priority?,read?`. | `NotificationDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `422`. | `/app/alertas`. |

### Simulador

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/companies/{company_id}/simulations/scenarios` | EMPRESA | `diagnostics.simulate` + membresía | Escenarios/variables habilitados por plan. | Query `page,page_size,search,sort=name`; filtros `category?,implemented?`. | `ScenarioDto[]` + `PaginationMeta`. | Auth/permiso/alcance, entitlement, `422`. | `/app/simulador`. |
| POST | `/api/v1/companies/{company_id}/simulations` | EMPRESA | `diagnostics.simulate` + membresía | Ejecuta y persiste snapshot reproducible. | `Idempotency-Key`; body `SimulationRunRequest`. | `SimulationDto` (`201`). | Auth/permiso/alcance, entitlement/limit, `409`, `422`. | `/app/simulador`. |
| GET | `/api/v1/companies/{company_id}/simulations` | EMPRESA | `diagnostics.read` + membresía | Historial de simulaciones. | Query `page,page_size,search,sort=-run_at`; filtros `scenario_code?,risk_level?,from?,to?`. | `SimulationDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `422`. | `/app/simulador`. |
| GET | `/api/v1/companies/{company_id}/simulations/{simulation_id}` | EMPRESA | `diagnostics.read` + membresía | Detalle reproducible. | Paths UUID. | `SimulationDto`. | Auth/permiso/alcance. | `/app/simulador/:id`. |

### Marketplace para empresa

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/marketplace/specialties` | EMPRESA, COLABORADOR, Público | Ninguno para lectura pública | Catálogo activo de especialidades. | Query `page,page_size,search,sort=category,name`; filtro `category?`. | `SpecialtyDto[]` + `PaginationMeta`. | `422`, `429`. | Marketplace, postulación, editor de perfil. |
| GET | `/api/v1/companies/{company_id}/marketplace/professionals` | EMPRESA | `marketplace.read` + membresía | Búsqueda/ranking para la empresa activa; devuelve exclusivamente la proyección pública sin PII ni archivos privados. | Query `page,page_size,search,sort=-average_rating`; filtros `specialty_id?,mode?,country?,city?,available?,min_rate?,max_rate?` (rates `DecimalString`). | `MarketplaceCollaboratorDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `403 ENTITLEMENT_REQUIRED`, `422`. | `/app/marketplace`. |
| GET | `/api/v1/companies/{company_id}/marketplace/professionals/{collaborator_id}` | EMPRESA | `marketplace.read` + membresía | Perfil público, servicios y resumen de reseñas para empresa con entitlement; no incluye correo, teléfono, CV ni credencial. | Paths `company_id,collaborator_id: UUID`. | `{profile:MarketplaceCollaboratorDto;services:ServiceDto[];review_summary:{average:DecimalString;count:number}}`. | Auth/permiso/alcance, `403 ENTITLEMENT_REQUIRED`, `404`. | `/app/marketplace/:id`. |
| GET | `/api/v1/companies/{company_id}/marketplace/professionals/{collaborator_id}/reviews` | EMPRESA | `marketplace.read` + membresía | Reseñas publicadas paginadas para empresa con acceso. | Query `page,page_size,sort=-published_at`; filtro `rating?`. | `ReviewDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `403 ENTITLEMENT_REQUIRED`, `404`, `422`. | Perfil profesional / panel reseñas. |
| GET | `/api/v1/companies/{company_id}/marketplace/professionals/{collaborator_id}/availability` | EMPRESA | `marketplace.read` + membresía | Slots reservables calculados con agenda servidor. | Query `service_id:UUID,from:Date,to:Date,timezone:IanaTimezone`. | `{slots:{starts_at:DateTime;ends_at:DateTime;mode:ServiceMode}[]}`. | Auth/permiso/alcance, `403 ENTITLEMENT_REQUIRED`, `404`, `422`. | Modal de reserva. |
| POST | `/api/v1/companies/{company_id}/marketplace/contact-requests` | EMPRESA | `marketplace.request.create` + membresía | Envía solicitud/reserva bajo la máquina aprobada y devuelve summaries suficientes para confirmar sin seeds. | `Idempotency-Key`; body `ContactRequestCreate`. | `CompanyContactRequestDto` (`201`). | Auth/permiso/alcance, entitlement/limit, `409 SLOT_UNAVAILABLE`, `422`; GATE-MARKETPLACE-PAGO. | Modal de reserva. |

### Plan, suscripción y pagos

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/companies/{company_id}/subscription` | EMPRESA | `billing.read` + membresía | Suscripción y entitlement de empresa explícita. | Path UUID. | `SubscriptionDto`. | Auth/permiso/alcance. | `/app/plan`, `/app/plan/suscripcion`, `/cambiar`. |
| POST | `/api/v1/companies/{company_id}/subscription/plan-changes` | EMPRESA | `billing.change_plan` + membresía | Programa cambio según ciclo; no confía en precio cliente. | `Idempotency-Key`, `If-Match`; body `{plan_code:string;effective:"NEXT_CYCLE";version:number}`. | `SubscriptionDto`. | Auth/permiso/alcance, `409`, `412`, `422`, `503`. | `/app/plan/cambiar`. |
| PATCH | `/api/v1/companies/{company_id}/subscription/renewal` | EMPRESA | `billing.manage` + membresía | Define renovación explícitamente, no toggle ambiguo. | `If-Match`; body `{auto_renew:boolean;version:number}`. | `SubscriptionDto`. | Auth/permiso/alcance, `409`, `412`, `422`. | `/app/plan/suscripcion`. |
| POST | `/api/v1/companies/{company_id}/subscription/cancellations` | EMPRESA | `billing.cancel` + membresía | Cancela renovación conservando acceso hasta fin. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `SubscriptionDto`. | Auth/permiso/alcance, `409`, `412`, `422`, `503`. | Modal cancelar suscripción. |
| GET | `/api/v1/companies/{company_id}/payment-methods` | EMPRESA | `billing.payment_methods.read` + membresía | Métodos tokenizados; jamás PAN/CVV. | Query `page,page_size,sort=-default`. | `PaymentMethodDto[]` + `PaginationMeta`. | Auth/permiso/alcance. | `/app/plan/metodos-pago`. |
| POST | `/api/v1/companies/{company_id}/payment-methods` | EMPRESA | `billing.payment_methods.write` + membresía | Registra token de proveedor. | `Idempotency-Key`; body `PaymentMethodTokenCreate`. | `PaymentMethodDto` (`201`). | Auth/permiso/alcance, `409`, `422`, `503`. | Modal método de pago. |
| PATCH | `/api/v1/companies/{company_id}/payment-methods/{method_id}` | EMPRESA | `billing.payment_methods.write` + membresía | Actualiza expiración. | `If-Match`; body `{expiry_month:number;expiry_year:number;version:number}`. | `PaymentMethodDto`. | Auth/permiso/alcance, `409`, `412`, `422`, `503`. | Editar método. |
| POST | `/api/v1/companies/{company_id}/payment-methods/{method_id}/make-default` | EMPRESA | `billing.payment_methods.write` + membresía | Selección predeterminada atómica. | `Idempotency-Key`, `If-Match`; body `{version:number}`. | `PaymentMethodDto`. | Auth/permiso/alcance, `409`, `412`, `503`. | Métodos de pago. |
| DELETE | `/api/v1/companies/{company_id}/payment-methods/{method_id}` | EMPRESA | `billing.payment_methods.write` + membresía | Elimina token si invariantes permiten. | `If-Match`; body `{version:number}`. | `204`. | Auth/permiso/alcance, `409` último/requerido, `412`, `503`. | Métodos de pago. |
| GET | `/api/v1/companies/{company_id}/payments` | EMPRESA | `billing.payments.read` + membresía | Historial de cobros/facturas. | Query `page,page_size,search,sort=-created_at`; filtros `status?,from?,to?,plan_code?`. | `SubscriptionPaymentDto[]` + `PaginationMeta`. | Auth/permiso/alcance, `422`. | `/app/plan/historial-pagos`. |

### Tutoriales y notificaciones comunes

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/tutorials` | EMPRESA, COLABORADOR | `tutorial.read` | Tutoriales publicados filtrados por audiencia servidor. | Query `page,page_size,search,sort=category,display_order`; filtros `module?,category?`. | `TutorialDto[]` + `PaginationMeta`. | Auth, `422`; GATE-AUDIENCIA. | `/app/tutoriales`. |
| GET | `/api/v1/notifications/users/me` | EMPRESA, COLABORADOR | `notifications.read` | Feed del actor, no de empresa implícita. | Query `page,page_size,search,sort=-created_at`; filtros `read?,priority?,type?`. | `NotificationDto[]` + `PaginationMeta`. | Auth, `422`. | Panel superior, `/app/notificaciones`. |
| PATCH | `/api/v1/notifications/users/me/{notification_id}` | EMPRESA, COLABORADOR | `notifications.read` | Marca una notificación leída/no leída. | `If-Match`; body `{read:boolean;version:number}`. | `NotificationDto`. | Auth/alcance, `412`, `422`. | Panel y notificaciones. |
| POST | `/api/v1/notifications/users/me/mark-all-read` | EMPRESA, COLABORADOR | `notifications.read` | Marca snapshot visible como leído. | Body `{before:DateTime}`. | `{updated_count:number;read_at:DateTime}`. | Auth, `422`. | `/app/notificaciones`. |

### Colaborador

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/collaborator/me/dashboard` | COLABORADOR | `collaborator.dashboard.read` | Agregador de KPIs, solicitudes y citas. | Query `month?:Date`. | `CollaboratorDashboardDto`. | Auth/permiso, `422`. | `/app/dashboard` colaborador. |
| GET | `/api/v1/collaborator/me/profile` | COLABORADOR | `collaborator.profile.read` | Perfil propio completo. | Sin body. | `CollaboratorProfileDto`. | Auth/permiso, `404`. | `/app/perfil`, `/app/perfil/editar`. |
| PATCH | `/api/v1/collaborator/me/profile` | COLABORADOR | `collaborator.profile.write` | Actualiza perfil y referencias de archivo ya disponibles. | `If-Match`; body `CollaboratorProfilePatch`. | `CollaboratorProfileDto`. | Auth/permiso, `409`, `412`, `422`; GATE-ARCHIVOS. | `/app/perfil/editar`, configuración colaborador. |
| PUT | `/api/v1/collaborator/me/specialties` | COLABORADOR | `collaborator.profile.write` | Reemplaza relaciones; exactamente una principal activa. | `If-Match`; body `{specialties:CollaboratorSpecialtyDto[];version:number}`. | `{specialties:CollaboratorSpecialtyDto[];version:number}`. | Auth/permiso, `409`, `412`, `422`. | Editor de especialidades. |
| GET | `/api/v1/collaborator/me/services` | COLABORADOR | `collaborator.services.read` | Servicios propios activos/inactivos. | Query `page,page_size,search,sort=name`; filtro `active?`. | `ServiceDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Perfil y editor de servicios. |
| POST | `/api/v1/collaborator/me/services` | COLABORADOR | `collaborator.services.write` | Crea servicio. | Body `ServiceCreate`. | `ServiceDto` (`201`). | Auth/permiso, entitlement/limit, `409`, `422`. | Diálogo de servicio. |
| PATCH | `/api/v1/collaborator/me/services/{service_id}` | COLABORADOR | `collaborator.services.write` | Edita servicio propio. | `If-Match`; body `Partial<ServiceCreate> & {active?:boolean;version:number}`. | `ServiceDto`. | Auth/permiso/alcance, `409`, `412`, `422`. | Diálogo/editor. |
| POST | `/api/v1/collaborator/me/services/{service_id}/deactivate` | COLABORADOR | `collaborator.services.write` | Desactiva sin borrar historial. | `If-Match`; body `{version:number}`. | `ServiceDto`. | Auth/permiso/alcance, `409`, `412`. | Editor de servicios. |
| GET | `/api/v1/collaborator/me/availability` | COLABORADOR | `collaborator.availability.read` | Horarios propios y versión. | Sin body. | `{timezone:IanaTimezone;blocks:AvailabilityBlockDto[];version:number}`. | Auth/permiso. | Editor de disponibilidad. |
| PUT | `/api/v1/collaborator/me/availability` | COLABORADOR | `collaborator.availability.write` | Reemplaza bloques validando solapes/modalidad/citas. | `If-Match`; body `AvailabilityReplace`. | `{timezone:IanaTimezone;blocks:AvailabilityBlockDto[];version:number}`. | Auth/permiso, `409`, `412`, `422`. | Editor de disponibilidad. |
| GET | `/api/v1/collaborator/me/public-preview` | COLABORADOR | `collaborator.profile.read` | Proyección exacta visible en marketplace, separada del perfil propio privado. | Sin body. | `{profile:MarketplaceCollaboratorDto;services:ServiceDto[];review_summary:{average:DecimalString;count:number}}`. | Auth/permiso. | `/app/perfil/vista-previa`. |
| GET | `/api/v1/collaborator/me/reviews` | COLABORADOR | `collaborator.reviews.read` | Reseñas propias, incluidas visibles según política. | Query `page,page_size,search,sort=-published_at`; filtros `rating?,status?`. | `ReviewDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/perfil`, `/app/perfil/resenas`. |
| GET | `/api/v1/collaborator/me/contact-requests` | COLABORADOR | `collaborator.requests.read` | Solicitudes recibidas con summaries de empresa/servicio para búsqueda, historial y cards sin seeds; el contacto depende de estado. | Query `page,page_size,search,sort=-created_at`; filtros `status?,from?,to?,company_id?`. | `CollaboratorContactRequestDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/solicitudes`. |
| GET | `/api/v1/collaborator/me/contact-requests/{request_id}` | COLABORADOR | `collaborator.requests.read` | Detalle propio con empresa/servicio permitidos y contacto nullable controlado por transición. | Path UUID. | `CollaboratorContactRequestDto`. | Auth/permiso/alcance. | `/app/solicitudes/:solicitudId`. |
| POST | `/api/v1/collaborator/me/contact-requests/{request_id}/accept` | COLABORADOR | `collaborator.requests.respond` | Valida slot, bloquea agenda, crea cita y transiciona atómicamente; el servidor decide si ya corresponde liberar contacto. | `Idempotency-Key`, `If-Match`; body `{version:number;mode:ServiceMode}`. | `{request:CollaboratorContactRequestDto;appointment:CollaboratorAppointmentDto}`. | Auth/permiso/alcance, `409 SLOT_UNAVAILABLE` o `STATE_CONFLICT`, `412`, `422`; GATE-MARKETPLACE-PAGO. | Diálogo aceptar solicitud. |
| POST | `/api/v1/collaborator/me/contact-requests/{request_id}/reject` | COLABORADOR | `collaborator.requests.respond` | Rechazo atómico con motivo, sin liberar contacto. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}` (longitud 10..500). | `CollaboratorContactRequestDto`. | Auth/permiso/alcance, `409`, `412`, `422`. | Diálogo rechazar solicitud. |
| GET | `/api/v1/collaborator/me/appointments` | COLABORADOR | `collaborator.appointments.read` | Próximas e históricas con summaries de empresa/servicio y contacto autorizado para render sin seeds. | Query `page,page_size,search,sort=starts_at`; filtros `status?,from?,to?`. | `CollaboratorAppointmentDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Solicitudes / próximas citas / dashboard. |
| GET | `/api/v1/collaborator/me/appointments/{appointment_id}` | COLABORADOR | `collaborator.appointments.read` | Detalle propio con summaries y contacto sujeto a la solicitud/estado autorizado. | Path UUID. | `CollaboratorAppointmentDto`. | Auth/permiso/alcance. | Panel de cita. |
| GET | `/api/v1/collaborator/me/notification-preferences` | COLABORADOR | `notifications.preferences.read` | Preferencias por categoría. | Sin body. | `{preferences:CollaboratorNotificationPreferenceDto[];version:number}`. | Auth/permiso. | Configuración colaborador. |
| PUT | `/api/v1/collaborator/me/notification-preferences` | COLABORADOR | `notifications.preferences.write` | Reemplaza matriz completa. | `If-Match`; body `{preferences:CollaboratorNotificationPreferenceDto[];version:number}`. | `{preferences:CollaboratorNotificationPreferenceDto[];version:number}`. | Auth/permiso, `412`, `422`. | Configuración colaborador. |

### Administración: dashboard, usuarios y postulaciones

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/dashboard` | ADMIN | `admin.dashboard.read` | Proyección agregada, sin transferir propiedad de dominios. | Query `from?:Date,to?:Date`. | `AdminDashboardDto`. | Auth/permiso, `422`. | `/app/dashboard` admin. |
| GET | `/api/v1/admin/users` | ADMIN | `identity.users.private.read` | Lista identity con PII para la pestaña Usuarios sin empresa; cada lectura y sus parámetros quedan auditados. | Query `page,page_size,search,sort=-created_at`; filtros `role?,status?,country?,has_company?`. | `AdminUserProjectionDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/usuarios`, pestaña Usuarios sin empresa. |
| POST | `/api/v1/admin/users` | ADMIN | `identity.users.create` + `identity.users.private.read` | Alta administrativa de cuenta; delega alta relacionada al módulo dueño y audita la respuesta privada. | `Idempotency-Key`; body `{role:Role;nombres:string;apellidos:string;correo:Email;telefono:Nullable<string>;pais:string;ciudad:string;temporary_password_delivery:"EMAIL";company:Nullable<CompanyCreate>;collaborator:Nullable<{specialization_area:string;profession:string;service_mode:CollaboratorProfileDto["service_mode"]}>}`. | `AdminUserProjectionDto` (`201`). | Auth/permiso, `409`, `422`, `503`; GATE-ROL. | Diálogo registro admin. |
| GET | `/api/v1/admin/users/{user_id}` | ADMIN | `identity.users.private.read` | Detalle administrativo identity con PII; lectura auditada. | Path UUID. | `AdminUserProjectionDto`. | Auth/permiso, `404`. | Drawer/detalle completo usuario. |
| GET | `/api/v1/admin/companies` | ADMIN | `company.companies.read` | Lista paginada PII-free para la pestaña Empresas: datos empresariales, contacto estrictamente corporativo, responsable por display name, plan y suscripción. No consulta ni devuelve correo/teléfono/cédula de identity. | Query `page,page_size,search,sort=-registered_at`; `search` sobre nombre comercial/legal, RUC, ciudad y contacto empresarial; filtros `status?,plan_code?,subscription_status?,province?`. | `AdminCompanyListItemDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/usuarios`, tabla/filtro/exportación Empresas. |
| GET | `/api/v1/admin/companies/{company_id}` | ADMIN | `company.companies.private.read` + `identity.users.private.read` | Detalle privado company-owned: contacto/representante, clasificación, giro, tamaño, etapa, declaración tributaria, obligación contable fiscal, objetivos, suscripción, actividad e identidad responsable; lectura auditada con recurso y propósito. | Path UUID. | `AdminCompanyDetailDto`; `recent_activity` máximo 20. | Auth/permisos compuestos, `404`. | `AdminUserDetailDrawer`. |
| GET | `/api/v1/admin/collaborators` | ADMIN | `marketplace.collaborators.read` | Lista paginada PII-free para Colaboradores con display name, profesión, área, modalidad, tarifa, disponibilidad, todas las especialidades, rating/reseñas, estado y registro; no devuelve correo, teléfono, ubicación privada ni documentos. | Query `page,page_size,search,sort=-registered_at`; `search` sobre display name/profesión/área/especialidades; filtros `status?,specialty_id?,availability_status?,service_mode?`. | `AdminCollaboratorListItemDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/usuarios`, tabla/filtro/exportación Colaboradores. |
| GET | `/api/v1/admin/collaborators/{collaborator_id}` | ADMIN | `marketplace.collaborators.private.read` + `identity.users.private.read` | Detalle privado autorizado y auditado: identidad/perfil, hasta 50 servicios, 50 horarios, métricas, 20 reseñas y 20 eventos recientes. | Path UUID. | `AdminCollaboratorDetailDto`; colecciones con máximos indicados. | Auth/permisos compuestos, `404`. | `AdminUserFullDetail`. |
| POST | `/api/v1/admin/users/{user_id}/suspend` | ADMIN | `identity.users.suspend` | Suspende acceso sin borrar dominios y devuelve solo estado/version, sin PII. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `AdminUserStatusDto`. | Auth/permiso, `403` autoprotección/último admin, `409`, `412`, `422`. | Detalle usuario. |
| POST | `/api/v1/admin/users/{user_id}/reactivate` | ADMIN | `identity.users.reactivate` | Reactiva acceso permitido y devuelve solo estado/version, sin PII. | `Idempotency-Key`, `If-Match`; body `{reason:Nullable<string>;version:number}`. | `AdminUserStatusDto`. | Auth/permiso, `409`, `412`, `422`. | Detalle usuario. |
| POST | `/api/v1/admin/users/{user_id}/deactivation-requests` | ADMIN | `identity.users.deactivate` | Solicita baja trazable; no borrado físico genérico. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `{status:"DEACTIVATION_SCHEDULED";effective_at:DateTime}` (`202`). | Auth/permiso, `409`, `412`, `422`. | Eliminar usuario empresa en detalle. |
| POST | `/api/v1/admin/companies/{company_id}/deactivation-requests` | ADMIN | `company.deactivate` | Desactiva empresa mediante módulo company y dependencias verificadas; confirma solo id/estado/versión, sin PII ni archivos. Tras éxito la UI invalida lista/detalle y solo vuelve a consultar el GET privado si conserva sus permisos compuestos. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `AdminCompanyStatusDto` (`202`). | Auth/permiso, `409`, `412`, `422`. | Drawer usuario/empresa. |
| POST | `/api/v1/admin/collaborators/{collaborator_id}/deactivation-requests` | ADMIN | `marketplace.collaborators.deactivate` | Desactiva perfil/visibilidad y conserva historial; confirma solo id/estado/versión, sin PII ni archivos. Tras éxito la UI invalida lista/detalle y solo vuelve a consultar el GET privado si conserva sus permisos compuestos. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `AdminCollaboratorStatusDto` (`202`). | Auth/permiso, `409` citas activas, `412`, `422`. | Detalle colaborador. |
| GET | `/api/v1/admin/professional-applications` | ADMIN | `marketplace.applications.read` | Lista postulaciones. | Query `page,page_size,search,sort=-created_at`; filtros `status?,specialty?,country?,from?,to?`. | `ProfessionalApplicationDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/usuarios`, pestaña postulaciones. |
| GET | `/api/v1/admin/professional-applications/{application_id}` | ADMIN | `marketplace.applications.read` | Detalle y archivos autorizados. | Path UUID. | `ProfessionalApplicationDto`. | Auth/permiso, `404`. | Diálogo revisión. |
| POST | `/api/v1/admin/professional-applications/{application_id}/start-review` | ADMIN | `marketplace.applications.review` | Transiciona pendiente a revisión y responde solo id/estado/versión. La UI invalida la lista y solo refetch del GET de detalle si el actor puede leer la postulación. | `Idempotency-Key`, `If-Match`; body `{version:number}`. | `ProfessionalApplicationStatusDto`. | Auth/permiso, `409`, `412`. | Diálogo revisión. |
| POST | `/api/v1/admin/professional-applications/{application_id}/approve` | ADMIN | `marketplace.applications.approve` | Aprueba, crea identidad/perfil, audita y emite Outbox atómicamente; confirma únicamente ids/estados/versiones de postulación, usuario y colaborador, sin PII ni archivos. La UI invalida sus queries y refetch cada GET privado solo si el actor posee el permiso de lectura correspondiente. | `Idempotency-Key`, `If-Match`; body `{version:number;initial_role:Role;notify:boolean}`. | `ProfessionalApplicationApprovalStatusDto`. | Auth/permiso, `409`, `412`, `422`, `503`; GATE-ROL/GATE-ARCHIVOS. | Diálogo aprobar. |
| POST | `/api/v1/admin/professional-applications/{application_id}/reject` | ADMIN | `marketplace.applications.reject` | Rechaza con motivo auditable y responde solo id/estado/versión. La UI invalida la lista y solo refetch del GET de detalle si el actor puede leer la postulación. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number;notify:boolean}`. | `ProfessionalApplicationStatusDto`. | Auth/permiso, `409`, `412`, `422`, `503`. | Diálogo rechazar. |

### Administración: planes, módulos y permisos

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/plans` | ADMIN | `billing.plans.read` | Catálogo completo y conteo de suscripciones. | Query `page,page_size,search,sort=display_order`; filtro `active?`. | `(PlanDto & {subscriber_count:number})[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/planes-permisos`. |
| POST | `/api/v1/admin/plans` | ADMIN | `billing.plans.create` | Crea plan con módulos/límites explícitos. | `Idempotency-Key`; body `SimpleCreateOf<PlanDto>`. | `PlanDto` (`201`). | Auth/permiso, `409`, `422`. | Diálogo plan. |
| PATCH | `/api/v1/admin/plans/{plan_id}` | ADMIN | `billing.plans.update` | Actualiza catálogo sin alterar contratos históricos indebidamente. | `If-Match`; body `SimplePatchOf<PlanDto>`. | `PlanDto`. | Auth/permiso, `409`, `412`, `422`. | Diálogo plan. |
| POST | `/api/v1/admin/plans/{plan_id}/deactivate` | ADMIN | `billing.plans.deactivate` | Retira de nuevas altas; rechaza si estrategia de dependencias falta. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `PlanDto`. | Auth/permiso, `409 ACTIVE_SUBSCRIPTIONS`, `412`, `422`. | Eliminar plan. |
| GET | `/api/v1/admin/plans/usage` | ADMIN | `billing.metrics.read` | Métricas agregadas por plan. | Query `from?:Date,to?:Date,page,page_size,sort=-subscribers`. | `{plan_id:UUID;plan_code:string;subscribers:number;companies:number;simulations:number;marketplace_contacts:number}[]` + `PaginationMeta`. | Auth/permiso, `422`. | Pestaña métricas por plan. |
| GET | `/api/v1/admin/modules` | ADMIN | `identity.permissions.read` | Catálogo de módulos/capabilities. | Query `page,page_size,search,sort=code`. | `{code:string;name:string;description:string}[]` + `PaginationMeta`. | Auth/permiso, `422`. | Pestaña permisos/módulos. |
| GET | `/api/v1/admin/role-permissions` | ADMIN | `identity.permissions.read` | Matriz efectiva solo lectura hasta decisión de edición. | Query `role?:Role,page,page_size,sort=role`. | `{role:Role;permissions:Permission[]}[]` + `PaginationMeta`. | Auth/permiso, `422`; GATE-ROL. | Pestaña permisos por rol. |

### Administración: comunicaciones, tutoriales y plantillas

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/communications` | ADMIN | `notifications.communications.read` | Lista comunicaciones. | Query `page,page_size,search,sort=-updated_at`; filtros `type?,status?,audience?,from?,to?`. | `CommunicationDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/alertas-contenido`. |
| POST | `/api/v1/admin/communications` | ADMIN | `notifications.communications.create` | Crea borrador o programación. | `Idempotency-Key`; body `CommunicationCreate` = campos de `CommunicationDto` excepto `id,updated_at,version`. | `CommunicationDto` (`201`). | Auth/permiso, `409`, `422`, `503`. | Diálogo comunicación. |
| PATCH | `/api/v1/admin/communications/{communication_id}` | ADMIN | `notifications.communications.update` | Edita comunicación no entregada. | `If-Match`; body `Partial<CommunicationCreate> & {version:number}`. | `CommunicationDto`. | Auth/permiso, `409`, `412`, `422`. | Diálogo comunicación. |
| POST | `/api/v1/admin/communications/{communication_id}/publish` | ADMIN | `notifications.communications.publish` | Publica/encola entrega con snapshot. | `Idempotency-Key`, `If-Match`; body `{version:number}`. | `CommunicationDto` (`202`). | Auth/permiso, `409`, `412`, `422`, `503`. | Publicar comunicación. |
| POST | `/api/v1/admin/communications/{communication_id}/archive` | ADMIN | `notifications.communications.archive` | Archiva sin borrar auditoría. | `Idempotency-Key`, `If-Match`; body `{reason:string;version:number}`. | `CommunicationDto`. | Auth/permiso, `409`, `412`, `422`. | Eliminar comunicación. |
| GET | `/api/v1/admin/email-templates` | ADMIN | `notifications.templates.read` | Lista plantillas. | Query `page,page_size,search,sort=-updated_at`; filtros `type?,status?,event?`. | `EmailTemplateDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Pestaña plantillas. |
| POST | `/api/v1/admin/email-templates` | ADMIN | `notifications.templates.create` | Crea plantilla con variables validadas. | Body `EmailTemplateCreate` = campos de `EmailTemplateDto` excepto `id,updated_at,version`. | `EmailTemplateDto` (`201`). | Auth/permiso, `409`, `422`. | Diálogo plantilla. |
| PATCH | `/api/v1/admin/email-templates/{template_id}` | ADMIN | `notifications.templates.update` | Edita plantilla. | `If-Match`; body `Partial<EmailTemplateCreate> & {version:number}`. | `EmailTemplateDto`. | Auth/permiso, `409`, `412`, `422`. | Diálogo plantilla. |
| POST | `/api/v1/admin/email-templates/{template_id}/archive` | ADMIN | `notifications.templates.archive` | Desactiva sin borrar entregas previas. | `If-Match`; body `{reason:string;version:number}`. | `EmailTemplateDto`. | Auth/permiso, `409`, `412`, `422`. | Eliminar plantilla. |
| GET | `/api/v1/admin/tutorials` | ADMIN | `notifications.tutorials.read` | Lista todas las audiencias/estados. | Query `page,page_size,search,sort=display_order`; filtros `module?,category?,audience?,status?`. | `TutorialDto[]` + `PaginationMeta`. | Auth/permiso, `422`; GATE-AUDIENCIA. | `/app/tutoriales` admin. |
| POST | `/api/v1/admin/tutorials` | ADMIN | `notifications.tutorials.create` | Crea tutorial con archivos confirmados. | Body `{module:string;title:string;description:string;category:string;audience:TutorialDto["audience"];video_file_id:UUID;thumbnail_file_id:Nullable<UUID>;duration_seconds:number;display_order:number;status:TutorialStatus}`. | `TutorialDto` (`201`). | Auth/permiso, `409`, `422`; GATE-ARCHIVOS/GATE-AUDIENCIA. | Diálogo tutorial. |
| PATCH | `/api/v1/admin/tutorials/{tutorial_id}` | ADMIN | `notifications.tutorials.update` | Edita metadata/archivo antes o después de publicación según política. | `If-Match`; body `{module?:string;title?:string;description?:string;category?:string;audience?:TutorialDto["audience"];video_file_id?:UUID;thumbnail_file_id?:Nullable<UUID>;duration_seconds?:number;display_order?:number;version:number}`. | `TutorialDto`. | Auth/permiso, `409`, `412`, `422`. | Diálogo tutorial. |
| POST | `/api/v1/admin/tutorials/{tutorial_id}/set-status` | ADMIN | `notifications.tutorials.publish` | Publica/oculta mediante transición. | `Idempotency-Key`, `If-Match`; body `{status:TutorialStatus;version:number}` con `BORRADOR` no permitido aquí. | `TutorialDto`. | Auth/permiso, `409`, `412`, `422`. | Toggle/acciones tutorial. |
| POST | `/api/v1/admin/tutorials/{tutorial_id}/archive` | ADMIN | `notifications.tutorials.archive` | Archiva tutorial; no borra analítica. | `If-Match`; body `{reason:string;version:number}`. | `TutorialDto`. | Auth/permiso, `409`, `412`, `422`. | Eliminar tutorial. |

### Administración: incidencias, seguridad, logs y auditoría

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/incidents` | ADMIN | `operations.incidents.read` | Incidencias observables. | Query `page,page_size,search,sort=-created_at`; filtros `status?,priority?,module?,from?,to?`. | `IncidentDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/incidencias-auditoria`. |
| PATCH | `/api/v1/admin/incidents/{incident_id}` | ADMIN | `operations.incidents.manage` | Asigna/prioriza/transiciona con campos permitidos. | `If-Match`; body `{status?:IncidentStatus;priority?:string;assignee?:Nullable<string>;resolution_note?:string;version:number}`. | `IncidentDto`. | Auth/permiso, `409`, `412`, `422`. | Drawer incidencia. |
| GET | `/api/v1/admin/security-alerts` | ADMIN | `security.alerts.read` | Alertas de seguridad con acceso restringido. | Query `page,page_size,search,sort=-created_at`; filtros `severity?,status?,type?,from?,to?`. | `SecurityAlertDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | `/app/admin/alertas-seguridad`. |
| POST | `/api/v1/admin/security-alerts/{alert_id}/resolve` | ADMIN | `security.alerts.resolve` | Resuelve con nota, sin patch genérico. | `Idempotency-Key`, `If-Match`; body `{resolution_note:string;version:number}`. | `SecurityAlertDto`. | Auth/permiso, `409`, `412`, `422`. | Drawer alerta. |
| GET | `/api/v1/admin/logs` | ADMIN | `operations.logs.read` | Logs operativos sanitizados. | Query `page,page_size,search,sort=-created_at`; filtros `module?,result?,user_id?,from?,to?`. | `LogDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Pestaña logs. |
| GET | `/api/v1/admin/audits` | ADMIN | `compliance.audit.read` | Auditoría inmutable. | Query `page,page_size,search,sort=-created_at`; filtros `module?,action?,actor_user_id?,resource_type?,resource_id?,from?,to?`. | `AuditDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Pestaña auditoría / actividad reciente. |

### Administración: configuración

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/settings` | ADMIN | `platform.settings.read` | Configuración y estado medido; secretos redactados. | Sin body. | `PlatformSettingsDto`. | Auth/permiso. | `/app/configuracion` admin. |
| PUT | `/api/v1/admin/settings` | ADMIN | `platform.settings.update` | Reemplaza settings editables; estado medido no es escribible. | `If-Match`; body `{platform_name:string;language:string;timezone:IanaTimezone;logo_mode:string;security:PlatformSettingsDto["security"];notifications:PlatformSettingsDto["notifications"];version:number}`. | `PlatformSettingsDto`. | Auth/permiso, `403 RECENT_AUTH_REQUIRED`, `412`, `422`, `503`. | Configuración admin. |

### Administración: catálogos de empresa y marketplace

Cada lista devuelve el DTO completo porque el formulario actual edita desde la fila. `active=false` es la baja lógica; no se expone borrado genérico.

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/company/industry-clusters` | ADMIN | `company.catalogs.read` | Lista clusters. | Query `page,page_size,search,sort=code`; filtro `active?`. | `IndustryClusterDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Catálogos. |
| POST | `/api/v1/admin/company/industry-clusters` | ADMIN | `company.catalogs.write` | Crea cluster. | Body `CreateOf<IndustryClusterDto>`. | `IndustryClusterDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario cluster. |
| PATCH | `/api/v1/admin/company/industry-clusters/{cluster_id}` | ADMIN | `company.catalogs.write` | Edita/activa/desactiva cluster. | `If-Match`; body `PatchOf<IndustryClusterDto>`. | `IndustryClusterDto`. | Auth/permiso, `409` dependencias, `412`, `422`. | Formulario cluster. |
| GET | `/api/v1/admin/company/economic-activities` | ADMIN | `company.catalogs.read` | Lista actividades CIIU. | Query `page,page_size,search,sort=ciiu_code`; filtros `sector?,category?,cluster_id?,active?`. | `EconomicActivityDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Catálogos. |
| POST | `/api/v1/admin/company/economic-activities` | ADMIN | `company.catalogs.write` | Crea actividad. | Body `CreateOf<EconomicActivityDto>`. | `EconomicActivityDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario actividad. |
| PATCH | `/api/v1/admin/company/economic-activities/{activity_id}` | ADMIN | `company.catalogs.write` | Edita/activa/desactiva actividad. | `If-Match`; body `PatchOf<EconomicActivityDto>`. | `EconomicActivityDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario actividad. |
| GET | `/api/v1/admin/company/corporate-structures` | ADMIN | `company.catalogs.read` | Lista estructuras. | Query `page,page_size,search,sort=code`; filtros `person_type?,active?`. | `CorporateStructureDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Catálogos. |
| POST | `/api/v1/admin/company/corporate-structures` | ADMIN | `company.catalogs.write` | Crea estructura. | Body `CreateOf<CorporateStructureDto>`. | `CorporateStructureDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario estructura. |
| PATCH | `/api/v1/admin/company/corporate-structures/{structure_id}` | ADMIN | `company.catalogs.write` | Edita/activa/desactiva estructura. | `If-Match`; body `PatchOf<CorporateStructureDto>`. | `CorporateStructureDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario estructura. |
| GET | `/api/v1/admin/company/taxpayer-types` | ADMIN | `company.catalogs.read` | Lista tipos de contribuyente. | Query `page,page_size,search,sort=code`; filtros `person_type?,tax_regime?,active?`. | `TaxpayerTypeDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Catálogos. |
| POST | `/api/v1/admin/company/taxpayer-types` | ADMIN | `company.catalogs.write` | Crea tipo. | Body `CreateOf<TaxpayerTypeDto>`. | `TaxpayerTypeDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario contribuyente. |
| PATCH | `/api/v1/admin/company/taxpayer-types/{taxpayer_type_id}` | ADMIN | `company.catalogs.write` | Edita/activa/desactiva tipo. | `If-Match`; body `PatchOf<TaxpayerTypeDto>`. | `TaxpayerTypeDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario contribuyente. |
| GET | `/api/v1/admin/marketplace/specialties` | ADMIN | `marketplace.specialties.read` | Lista especialidades profesionales. | Query `page,page_size,search,sort=category,name`; filtros `category?,active?`. | `SpecialtyDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Catálogos. |
| POST | `/api/v1/admin/marketplace/specialties` | ADMIN | `marketplace.specialties.write` | Crea especialidad. | Body `{code:string;name:string;category:string;description:Nullable<string>;active:boolean}`. | `SpecialtyDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario especialidad. |
| PATCH | `/api/v1/admin/marketplace/specialties/{specialty_id}` | ADMIN | `marketplace.specialties.write` | Edita/activa/desactiva especialidad. | `If-Match`; body `{code?:string;name?:string;category?:string;description?:Nullable<string>;active?:boolean;version:number}`. | `SpecialtyDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario especialidad. |

### Administración: normativa y obligaciones

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/tax/legal-norms` | ADMIN | `tax.norms.read` | Lista normas. | Query `page,page_size,search,sort=-effective_date`; filtros `type?,institution?,status?`. | `LegalNormDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Normativa. |
| POST | `/api/v1/admin/tax/legal-norms` | ADMIN | `tax.norms.write` | Crea norma. | Body `CreateOf<LegalNormDto>`. | `LegalNormDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario norma. |
| PATCH | `/api/v1/admin/tax/legal-norms/{norm_id}` | ADMIN | `tax.norms.write` | Edita/transiciona norma. | `If-Match`; body `PatchOf<LegalNormDto>`. | `LegalNormDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario norma. |
| GET | `/api/v1/admin/tax/obligation-definitions` | ADMIN | `tax.obligations.read` | Lista definiciones. | Query `page,page_size,search,sort=code`; filtros `category?,institution?,periodicity?,active?`. | `ObligationDefinitionDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Obligaciones. |
| POST | `/api/v1/admin/tax/obligation-definitions` | ADMIN | `tax.obligations.write` | Crea definición. | Body `CreateOf<ObligationDefinitionDto>`. | `ObligationDefinitionDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario obligación. |
| PATCH | `/api/v1/admin/tax/obligation-definitions/{definition_id}` | ADMIN | `tax.obligations.write` | Edita/activa/desactiva definición. | `If-Match`; body `PatchOf<ObligationDefinitionDto>`. | `ObligationDefinitionDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario obligación. |
| GET | `/api/v1/admin/tax/obligation-rules` | ADMIN | `tax.rules.read` | Lista reglas de aplicabilidad. | Query `page,page_size,search,sort=priority`; filtros `obligation_id?,legal_norm_id?,active?,valid_on?`. | `ObligationRuleDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Reglas. |
| POST | `/api/v1/admin/tax/obligation-rules` | ADMIN | `tax.rules.write` | Crea regla; el servidor analiza fórmulas con parser controlado y deriva los booleanos de validación. | Body `ObligationRuleWrite`. | `ObligationRuleDto` (`201`). | Auth/permiso, `409`, `422 FORMULA_INVALID`. | Formulario regla. |
| PATCH | `/api/v1/admin/tax/obligation-rules/{rule_id}` | ADMIN | `tax.rules.write` | Edita regla y revalida cualquier fórmula modificada en el mismo guardado. | `If-Match`; body `Partial<ObligationRuleWrite> & {version:number}`. | `ObligationRuleDto`. | Auth/permiso, `409`, `412`, `422 FORMULA_INVALID`. | Formulario regla. |
| GET | `/api/v1/admin/tax/normative-parameters` | ADMIN | `tax.parameters.read` | Lista parámetros versionados. | Query `page,page_size,search,sort=code,-valid_from`; filtros `category?,value_type?,legal_norm_id?,active?,valid_on?`. | `NormativeParameterDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Parámetros normativos. |
| POST | `/api/v1/admin/tax/normative-parameters` | ADMIN | `tax.parameters.write` | Crea parámetro con representación tipada. | Body `CreateOf<NormativeParameterDto>`. | `NormativeParameterDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario parámetro normativo. |
| PATCH | `/api/v1/admin/tax/normative-parameters/{parameter_id}` | ADMIN | `tax.parameters.write` | Edita/activa/desactiva parámetro sin reescribir uso histórico. | `If-Match`; body `PatchOf<NormativeParameterDto>`. | `NormativeParameterDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario parámetro normativo. |

### Administración: motor financiero, indicadores y benchmarks

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/finance/concepts` | ADMIN | `finance.concepts.read` | Lista conceptos de carga. | Query `page,page_size,search,sort=block,display_order`; filtros `block?,data_type?,universal?,active?`. | `FinancialConceptDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Motor financiero. |
| POST | `/api/v1/admin/finance/concepts` | ADMIN | `finance.concepts.write` | Crea concepto tipado. | Body `CreateOf<FinancialConceptDto>`. | `FinancialConceptDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario concepto. |
| PATCH | `/api/v1/admin/finance/concepts/{concept_id}` | ADMIN | `finance.concepts.write` | Edita/activa/desactiva concepto. | `If-Match`; body `PatchOf<FinancialConceptDto>`. | `FinancialConceptDto`. | Auth/permiso, `409` usos publicados, `412`, `422`. | Formulario concepto. |
| GET | `/api/v1/admin/finance/cluster-concepts` | ADMIN | `finance.cluster_concepts.read` | Lista asociaciones cluster-concepto. | Query `page,page_size,search,sort=cluster_id`; filtros `cluster_id?,concept_id?,required?`. | `ClusterConceptDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Conceptos por cluster. |
| POST | `/api/v1/admin/finance/cluster-concepts` | ADMIN | `finance.cluster_concepts.write` | Crea asociación única. | Body `{cluster_id:UUID;financial_concept_id:UUID;required:boolean}`. | `ClusterConceptDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario asociación. |
| PATCH | `/api/v1/admin/finance/cluster-concepts/{cluster_concept_id}` | ADMIN | `finance.cluster_concepts.write` | Cambia obligatoriedad. | `If-Match`; body `{required:boolean;version:number}`. | `ClusterConceptDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario asociación. |
| GET | `/api/v1/admin/finance/derived-magnitudes` | ADMIN | `finance.magnitudes.read` | Lista magnitudes financieras derivadas y revisión activa. | Query `page,page_size,search,sort=code`; filtros `cluster_id?,active?`. | `DerivedMagnitudeDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Magnitudes. |
| POST | `/api/v1/admin/finance/derived-magnitudes` | ADMIN | `finance.magnitudes.write` | Crea magnitud financiera y valida su expresión con el parser controlado en el mismo guardado. | Body `DerivedMagnitudeWrite`. | `DerivedMagnitudeDto` (`201`). | Auth/permiso, `409`, `422 FORMULA_INVALID`. | Formulario magnitud. |
| PATCH | `/api/v1/admin/finance/derived-magnitudes/{magnitude_id}` | ADMIN | `finance.magnitudes.write` | Edita/activa/desactiva magnitud financiera y revalida la expresión modificada. | `If-Match`; body `Partial<DerivedMagnitudeWrite> & {version:number}`. | `DerivedMagnitudeDto`. | Auth/permiso, `409`, `412`, `422 FORMULA_INVALID`. | Formulario magnitud. |
| GET | `/api/v1/admin/finance/indicator-definitions` | ADMIN | `finance.indicators.read` | Lista definiciones y fórmulas financieras; no incluye pesos ni umbrales de salud. | Query `page,page_size,search,sort=factor,code`; filtros `factor?,unit?,active?`. | `IndicatorDefinitionDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Indicadores. |
| POST | `/api/v1/admin/finance/indicator-definitions` | ADMIN | `finance.indicators.write` | Crea definición financiera y valida la fórmula con parser controlado. | Body `IndicatorDefinitionWrite`. | `IndicatorDefinitionDto` (`201`). | Auth/permiso, `409`, `422 FORMULA_INVALID`. | Formulario indicador. |
| PATCH | `/api/v1/admin/finance/indicator-definitions/{indicator_id}` | ADMIN | `finance.indicators.write` | Edita definición financiera y revalida la fórmula modificada; no escribe configuración de salud. | `If-Match`; body `Partial<IndicatorDefinitionWrite> & {version:number}`. | `IndicatorDefinitionDto`. | Auth/permiso, `409`, `412`, `422 FORMULA_INVALID`. | Formulario indicador. |
| GET | `/api/v1/admin/finance/cluster-indicators` | ADMIN | `finance.cluster_indicators.read` | Lista asociaciones cluster-indicador financiero. | Query `page,page_size,search,sort=cluster_id`; filtros `cluster_id?,indicator_id?,primary?,active?`. | `ClusterIndicatorDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Indicadores por cluster. |
| POST | `/api/v1/admin/finance/cluster-indicators` | ADMIN | `finance.cluster_indicators.write` | Crea asociación financiera. | Body `{cluster_id:UUID;indicator_id:UUID;primary:boolean;active:boolean}`. | `ClusterIndicatorDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario asociación. |
| PATCH | `/api/v1/admin/finance/cluster-indicators/{cluster_indicator_id}` | ADMIN | `finance.cluster_indicators.write` | Edita principal/estado de la asociación financiera. | `If-Match`; body `{primary?:boolean;active?:boolean;version:number}`. | `ClusterIndicatorDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario asociación. |
| GET | `/api/v1/admin/finance/benchmarks` | ADMIN | `finance.benchmarks.read` | Lista benchmarks financieros versionados. | Query `page,page_size,search,sort=-reference_period`; filtros `cluster_id?,indicator_id?,company_size_band?,active?,valid_on?`. | `BenchmarkDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Benchmarks. |
| POST | `/api/v1/admin/finance/benchmarks` | ADMIN | `finance.benchmarks.write` | Crea benchmark financiero. | Body `CreateOf<BenchmarkDto>`. | `BenchmarkDto` (`201`). | Auth/permiso, `409`, `422` percentiles/fechas. | Formulario benchmark. |
| PATCH | `/api/v1/admin/finance/benchmarks/{benchmark_id}` | ADMIN | `finance.benchmarks.write` | Edita/activa/desactiva benchmark financiero. | `If-Match`; body `PatchOf<BenchmarkDto>`. | `BenchmarkDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario benchmark. |

### Administración: diagnóstico y escenarios

| METHOD | PATH | Rol permitido | Permiso requerido | Descripción | Request | Response | Errores principales | Pantalla(s) |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/diagnostics/financial-health-config` | ADMIN | `diagnostics.health_config.read` | Lee la revisión activa de pesos por factor/indicador y umbrales de salud; diagnostics referencia códigos finance publicados sin leer/escribir sus tablas. | Sin body. | `FinancialHealthConfigDto`. | Auth/permiso, `404`. | Admin parámetros / composición Salud financiera. |
| PATCH | `/api/v1/admin/diagnostics/financial-health-config` | ADMIN | `diagnostics.health_config.write` | Crea una nueva revisión efectiva tras validar sumas, códigos/factores finance y cutoffs lower-bound descendentes con un único fallback final; no usa parser ni muta definiciones finance. | `If-Match`; body `FinancialHealthConfigPatch`. | `FinancialHealthConfigDto`. | Auth/permiso, `409`, `412`, `422 BUSINESS_RULE_VIOLATION`. | Admin parámetros / composición Salud financiera. |
| GET | `/api/v1/admin/diagnostics/scenarios` | ADMIN | `diagnostics.scenarios.read` | Lista escenarios con variables/resultados. | Query `page,page_size,search,sort=code`; filtros `category?,active?`. | `ScenarioDefinitionDto[]` + `PaginationMeta`. | Auth/permiso, `422`. | Admin parámetros / Simulador. |
| POST | `/api/v1/admin/diagnostics/scenarios` | ADMIN | `diagnostics.scenarios.write` | Crea escenario. | Body `{code:string;name:string;category:ScenarioDto["category"];description:string;active:boolean}`. | `ScenarioDefinitionDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario escenario. |
| PATCH | `/api/v1/admin/diagnostics/scenarios/{scenario_id}` | ADMIN | `diagnostics.scenarios.write` | Edita/activa/desactiva escenario. | `If-Match`; body `{name?:string;category?:ScenarioDto["category"];description?:string;active?:boolean;version:number}`. | `ScenarioDefinitionDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario escenario. |
| POST | `/api/v1/admin/diagnostics/scenarios/{scenario_id}/variables` | ADMIN | `diagnostics.scenarios.write` | Añade variable al escenario dueño. | Body `ScenarioVariableCreate`. | `ScenarioVariableDefinitionDto` (`201`). | Auth/permiso, `409`, `422`. | Formulario variable. |
| PATCH | `/api/v1/admin/diagnostics/scenarios/{scenario_id}/variables/{variable_id}` | ADMIN | `diagnostics.scenarios.write` | Edita variable anidada. | `If-Match`; body `Partial<ScenarioVariableCreate> & {version:number}`. | `ScenarioVariableDefinitionDto`. | Auth/permiso, `409`, `412`, `422`. | Formulario variable. |
| POST | `/api/v1/admin/diagnostics/scenarios/{scenario_id}/results` | ADMIN | `diagnostics.scenarios.write` | Añade resultado y valida su fórmula con parser controlado. | Body `ScenarioResultWrite`. | `ScenarioResultDefinitionDto` (`201`). | Auth/permiso, `409`, `422 FORMULA_INVALID`. | Formulario resultado. |
| PATCH | `/api/v1/admin/diagnostics/scenarios/{scenario_id}/results/{result_id}` | ADMIN | `diagnostics.scenarios.write` | Edita resultado y revalida la fórmula modificada. | `If-Match`; body `Partial<ScenarioResultWrite> & {version:number}`. | `ScenarioResultDefinitionDto`. | Auth/permiso, `409`, `412`, `422 FORMULA_INVALID`. | Formulario resultado. |

## Mapeo de tipos frontend a DTO/concepto backend

| Frontend actual | DTO/concepto de API | Nota de migración |
|---|---|---|
| `AppRole`, `AuthUser` | `Role`, `AuthUserDto`, sesión identity | `mfaHabilitado` solo refleja estado servidor; rol sujeto a GATE-ROL. |
| `Empresa` | `CompanyDto`, `CompanyCreate`, `CompanyCatalogsDto` + membresía company | `plan` se reemplaza por `plan_code`; el agregador pre-company aporta actividad/régimen/contribuyente por ID, el cluster se deriva en servidor y estructura puede quedar pendiente porque el alta no la captura. Provincia y Sí/No siguen locales. |
| `RegistroFinanciero`, `EstadoRegistroFinanciero` | `FinancialRecordDto`, borrador/publicación finance | Todos los números monetarios pasan a `DecimalString`; versión de negocio se separa de `version` técnica. |
| `ChartSeriesPoint`, `Kpi` | Proyecciones `CompanyDashboardDto` | Íconos/tonos formateados siguen siendo view model. |
| `Indicador`, `IndicadorCalculado`, `SaludFinanciera` | `IndicatorDto` de finance; `FinancialHealthDto` y `FinancialHealthConfigDto` de diagnostics | El frontend formatea `value` según `unit`; finance posee fórmula, cálculo y benchmark versionados. Diagnostics consume esos outputs y posee pesos/cutoffs lower-bound versionados con fallback null, sin escritura cross-module. |
| `Obligacion`, `ObligacionCatalogo`, `ObligacionEmpresa` | `ObligationDefinitionDto`, `CompanyObligationDto` | Estado y fecha se derivan con reloj servidor; recordatorio es caso de uso. |
| `EscenarioSimulacion`, `VariableEscenario`, `Simulacion`, `ResultadoSimulacion` | `ScenarioDto`, `SimulationRunRequest`, `SimulationDto`, `SimulationResultDto` | Entradas tipadas, snapshot de reglas y Decimal. |
| `EspecialidadProfesional`, `EspecialidadColaboradorRelacion` | `SpecialtyDto`, `CollaboratorSpecialtyDto` | Relación y principal validados en servidor. |
| `ColaboradorMarketplace` | `MarketplaceCollaboratorDto` para marketplace; `CollaboratorProfileDto` para perfil propio/admin autorizado | La proyección empresarial nunca contiene correo, teléfono, CV ni credencial; no se aplica nulling informal a un DTO privado. |
| `ServicioProfesional`, icono local | `ServiceDto` | `icon_key` es metadata permitida, Lucide continúa en frontend. |
| `HorarioDisponibilidad` | `AvailabilityBlockDto` | Zona IANA, validación de solape/citas servidor. |
| `ResenaColaborador` | `ReviewDto` | Moderación conserva `OCULTA`; solo publicada en marketplace. |
| `SolicitudContacto`, `EstadoSolicitudContacto` | `CompanyContactRequestDto`, `CollaboratorContactRequestDto` | DTO por actor con summaries de contraparte/servicio; `released_contact` solo lo llena el servidor tras la transición autorizada por GATE-MARKETPLACE-PAGO. |
| `Cita`, `EstadoCita` | `AppointmentDto`, `CollaboratorAppointmentDto` | Creación al aceptar es atómica; la proyección colaborador incluye summaries para próximas citas sin depender de seeds. |
| `PlanCodigo`, `PlanCatalogo`, `PlanRecord` | `PlanDto` | Código/ID/límites sujetos a GATE-PLAN. |
| `MetodoPago`, `NuevoMetodoPago` | `PaymentMethodDto`, `PaymentMethodTokenCreate` | El navegador nunca envía PAN a SAFE si el proveedor permite tokenización directa. |
| `PagoSuscripcion` | `SubscriptionPaymentDto` | Dinero como string + moneda; factura como URL autorizada. |
| `PreferenciaUsuario` | `UserPreferencesDto` | Tema permanece local; el resto persiste en notifications/identity. |
| `DocumentoLegal` | `LegalDocumentDto`, `LegalAcceptanceDto` | Documento versionado y aceptación auditable. |
| `VideoTutorial`, `AudienciaTutorial`, `TutorialRecord` | `TutorialDto` | Audiencia sujeta a GATE-AUDIENCIA. |
| `Notificacion`, `NotificacionColaborador` | `NotificationDto` | Feed actor-owned bajo `/users/me`. |
| `PreferenciaNotificacionColaborador` | `CollaboratorNotificationPreferenceDto` | Matriz reemplazada con concurrencia. |
| `UserRecord`, `CompanyRecord`, `CollaboratorRecord`, `ApplicationRecord` | `AdminUserProjectionDto`, `AdminUserStatusDto`, `AdminCompanyStatusDto`, `AdminCollaboratorStatusDto`, `ProfessionalApplicationStatusDto`, `ProfessionalApplicationApprovalStatusDto`, `AdminCompanyListItemDto`, `AdminCompanyDetailDto`, `AdminCollaboratorListItemDto`, `AdminCollaboratorDetailDto`, `ProfessionalApplicationDto` | Identity conserva usuarios privados; las listas company/marketplace son PII-free y los detalles privados exigen permisos compuestos/auditoría. Las mutaciones sin lectura privada devuelven solo ids/estados/versiones y la UI invalida/refetch las lecturas autorizadas, sin hidratar DTOs ricos desde comandos. El mapper empresarial separa `fiscal.accounting_required` de `onboarding_profile.declares_taxes`. |
| `CommunicationRecord`, `EmailTemplateRecord` | `CommunicationDto`, `EmailTemplateDto` | Publicar/archivar son acciones, no patch arbitrario. |
| `SecurityAlertRecord`, `IncidentRecord`, `LogRecord`, `AuditRecord` | `SecurityAlertDto`, `IncidentDto`, `LogDto`, `AuditDto` | Auditoría/logs son inmutables; alertas/incidencias tienen acciones limitadas. |
| `AdminSettings` | `PlatformSettingsDto` | Estado operativo proviene de telemetría y no es escribible. |
| `EntityRecord` y colecciones de `schemas.ts` | DTOs administrativos tipados anteriores | Se elimina `Record<string, unknown>` del borde; company posee catálogos corporativos, tax sus reglas, finance conceptos/magnitudes/indicadores/asociaciones/benchmarks, diagnostics sus escenarios/resultados y marketplace sus perfiles. |
| `LucideIcon`, `Tono`, `NavItem`, textos formateados | View models frontend | No cruzan HTTP salvo claves/tonos semánticos explícitos. |

## Gates contractuales y decisiones no resueltas

Una ruta marcada con gate no entra en OpenAPI de producción —o responde `404 CONTRACT_GATE_CLOSED` en un entorno de prototipo— hasta existir decisión escrita, migración y pruebas.

### GATE-ROL

Resolver vocabulario canónico entre `EMPRESA`, `COLABORADOR`, `ADMIN`, `USUARIO_EMPRESA` y `ADMINISTRADOR`; mapping de seed; separación rol/permisos; reglas de último admin. Este contrato usa temporalmente los tres roles de `AuthContext` y nunca los toma del cliente.

### GATE-PLAN

Definir ID/código estable, fuente única del catálogo, semántica de `unlimited`, claves canónicas de límites y compatibilidad con nombres/textos actuales. No activar administración/cobro hasta cerrar esta decisión.

### GATE-MARKETPLACE-PAGO

Decidir si existe pago/comisión. Si existe: proveedor, quién cobra, orden `PENDIENTE_PAGO→PAGADA→ENVIADA→ACEPTADA→CONTACTO_LIBERADO`, momento de bloqueo/liberación, cancelación y reembolso. Si no existe: retirar estados de pago mediante versión mayor/migración. No se adopta el salto mock `ENVIADA→CONTACTO_LIBERADO` como regla.

### GATE-FINANZAS

Decidir unicidad empresa/período, corrección/publicación/reemplazo, quién edita, tolerancia de balance (el `0.01` mock no es autoritativo), numeración de versión y efectos derivados. La propuesta borrador mutable/publicado inmutable del documento arquitectónico no se vuelve contrato hasta aprobación; `publish` queda cerrado.

### GATE-AUDIENCIA

Unificar `EMPRESA|COLABORADOR` con `ADMINISTRADOR|TODOS`, expansión de `TODOS`, visibilidad admin y migración. Hasta entonces solo se sirven audiencias explícitamente compatibles.

### GATE-ARCHIVOS

Por cada `FilePurpose` decidir proveedor, límite, MIME y magic bytes, antivirus/cuarentena, cifrado, URL firmada, thumbnails, retención y borrado. Valores observados de 5 MB foto y 10 MB CV/credencial son evidencia, no política aprobada; postulación/tutorial sin límite no se replica.

### GATE-CONTACTO

No se crea almacenamiento ni entrega a partir del `setEnviado(true)` local. Antes de habilitar, decidir propietario, SLA, antispam, consentimiento, retención, auditoría y campos. Propuesta pendiente, no vigente:

```ts
type ContactSubmissionCreate = { first_name:string; last_name:string; company_name:string; email:Email; interests:string[]; message:Nullable<string>; privacy_document_id:UUID; privacy_version:string; privacy_accepted:true };
type ContactSubmissionReceipt = { submission_id:UUID; accepted_at:DateTime; sla_message:string };
```

### GATE-ESTADO-OPERATIVO

Definir telemetría real, visibilidad y editabilidad. Nunca aceptar del body valores como «Operativo» para API, base de datos o correo. Hasta integrar observabilidad, `public_system_status[].status` será `UNKNOWN`.

## Cobertura de pantallas y exclusiones deliberadas

- Las 12 rutas públicas de `App.tsx` quedan cubiertas por contenido estático frontend, planes, legal, auth, postulación y el gate de contacto. `/como-funciona`, `/acerca` y `/trabaja-con-safe` no necesitan persistencia propia.
- Las 40 rutas protegidas explícitas quedan cubiertas por agregadores o endpoints de sus módulos. Los resolutores de dashboard/configuración/tutoriales seleccionan endpoints por rol; los guards React no sustituyen autorización.
- Preferencia de tema en `useTemaPreferencia.ts` permanece en `localStorage`: es preferencia local, no mock de backend.
- Exportar Excel en pantallas admin puede seguir generándose desde la página recibida solo para datasets pequeños. Si se exige exportación completa/auditable, se diseñará un job/export endpoint por dominio; no se inventa uno genérico aquí.
- No hay endpoints de reemplazo de colección, edición de colección arbitraria, acceso ORM, ejecución de fórmula, cambio de reloj ni escritura directa de auditoría/logs/health.

## Requisitos de aceptación de implementación futura

1. OpenAPI representa exactamente DTOs, enums, errores, cookies, CSRF, idempotencia, ETags y permisos documentados.
2. Pruebas de IDOR intercambian `company_id` y IDs hijos entre dos empresas/actores; no filtran existencia.
3. Pruebas concurrentes cubren publicación, obligación, reserva, método predeterminado, suscripción y comandos admin.
4. Pruebas monetarias verifican strings decimales, escalas, `ROUND_HALF_EVEN` y fórmulas normativas versionadas.
5. Tests de contrato generan el cliente TypeScript y comparan sin drift; E2E migra pantalla por pantalla.
6. Cada gate cerrado se refleja como decisión versionada antes de habilitar su operación.
