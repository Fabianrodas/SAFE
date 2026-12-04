"""Safe response contracts for marketplace search."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)


class MarketplaceSpecialty(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    categoria: str | None


class MarketplaceProfessional(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    nombres: str
    apellidos: str
    area_especializacion: str
    profesion: str
    trabajo_actual: str | None
    descripcion_profesional: str
    modalidad_atencion: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]
    pais_atencion: str
    ciudad_atencion: str
    zona_horaria: str
    tarifa_referencial: float
    anios_experiencia: int
    cv_visible: bool
    estado_disponibilidad: Literal["DISPONIBLE"]
    visible_marketplace: Literal[True]
    estado: Literal["ACTIVO"]
    especialidad_ids: list[UUID]
    especialidad_principal_id: UUID | None
    calificacion_promedio: float
    cantidad_resenas: int
    tiene_servicios_activos: bool


class MarketplaceSearchResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[MarketplaceProfessional]
    featured: list[MarketplaceProfessional]
    especialidades: list[MarketplaceSpecialty]
    total: int
    page: int
    page_size: int
    total_pages: int


class MarketplacePublicProfessional(MarketplaceProfessional):
    """Detail projection; private license and credential fields are never included."""

    cv_url: str | None
    foto_perfil_url: str | None


class MarketplaceService(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    nombre: str
    descripcion: str | None
    duracion_estimada_minutos: int | None
    tarifa_referencial: Decimal
    moneda: Literal["USD"]
    modalidad: Literal["VIRTUAL", "PRESENCIAL"]


class MarketplaceSchedule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    dia_semana: int
    hora_inicio: time
    hora_fin: time
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]


class MarketplaceProfileResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profesional: MarketplacePublicProfessional
    especialidades: list[MarketplaceSpecialty]
    servicios: list[MarketplaceService]
    horarios: list[MarketplaceSchedule]


class MarketplaceReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    autor_empresa: str
    calificacion: int
    comentario: str
    fecha: date


class MarketplaceReviewsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[MarketplaceReview]
    total: int
    page: int
    page_size: int
    total_pages: int


class MarketplaceAvailabilitySlot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hora_inicio: time
    hora_fin: time
    ocupado: bool


class MarketplaceAvailabilityDay(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fecha: date
    slots: list[MarketplaceAvailabilitySlot]


class MarketplaceAvailabilityResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    zona_horaria: str
    fecha_desde: date
    fecha_hasta: date
    dias: list[MarketplaceAvailabilityDay]


class MarketplaceReservationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    servicio_id: UUID
    fecha_preferida: date
    hora_preferida: time
    descripcion: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
    ]

    @field_validator("hora_preferida")
    @classmethod
    def require_minute_precision(cls, value: time) -> time:
        if value.second or value.microsecond or value.tzinfo is not None:
            raise ValueError("La hora debe expresarse en minutos locales sin zona horaria.")
        return value


class MarketplaceReservationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    servicio_id: UUID
    estado: Literal["PENDIENTE_PAGO", "ENVIADA"]
    fecha_preferida: date
    hora_preferida: time
    descripcion: str
    monto_cotizado: Decimal
    moneda: Literal["USD"]
    nombre_servicio: str
    descripcion_servicio: str | None
    duracion_estimada_minutos: int
    modalidad: Literal["VIRTUAL", "PRESENCIAL"]
    zona_horaria: str
    hold_expira_at: datetime | None
    created_at: datetime


class MarketplaceCheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MarketplacePaymentEventRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["payment.succeeded", "payment.failed"]


class MarketplacePaymentSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    estado: Literal["PENDIENTE", "APROBADO", "RECHAZADO", "REEMBOLSADO"]
    monto: Decimal
    moneda: Literal["USD"]
    comision_porcentaje: Decimal
    comision: Decimal
    neto_profesional: Decimal
    proveedor: Literal["SAFE_MOCK"]
    fecha_intento: datetime
    fecha_confirmacion: datetime | None
    contacto_liberado_at: datetime | None


class MarketplacePaymentStatusResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    solicitud_id: UUID
    solicitud_estado: Literal[
        "PENDIENTE_PAGO",
        "PAGADA",
        "ENVIADA",
        "ACEPTADA",
        "RECHAZADA",
        "CONTACTO_LIBERADO",
        "FINALIZADA",
        "CANCELADA",
        "CADUCADA",
    ]
    hold_expira_at: datetime
    hold_vigente: bool
    pago: MarketplacePaymentSummary | None
    simulacion_permitida: bool


MarketplaceRequestState = Literal[
    "PENDIENTE_PAGO",
    "PAGADA",
    "ENVIADA",
    "ACEPTADA",
    "RECHAZADA",
    "CONTACTO_LIBERADO",
    "FINALIZADA",
    "CANCELADA",
    "CADUCADA",
]


class MarketplaceRequestCancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    motivo: str = Field(min_length=10, max_length=500)


class MarketplaceRescheduleProposalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    fecha_local: datetime
    motivo: str = Field(min_length=10, max_length=500)

    @field_validator("fecha_local")
    @classmethod
    def require_local_wall_time(cls, value: datetime) -> datetime:
        if value.tzinfo is not None and value.utcoffset() is not None:
            raise ValueError("Indica la fecha y hora local de la cita, sin zona en el valor.")
        return value


class MarketplaceRescheduleDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    aceptar: bool
    motivo: str | None = Field(default=None, min_length=10, max_length=500)

    @model_validator(mode="after")
    def require_rejection_reason(self) -> "MarketplaceRescheduleDecisionRequest":
        if not self.aceptar and not self.motivo:
            raise ValueError("Explica brevemente por qué no aceptas el nuevo horario.")
        return self


class MarketplaceRescheduleProposal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    fecha_inicio: datetime
    fecha_fin: datetime
    zona_horaria: str
    motivo: str
    estado: Literal["PENDIENTE", "ACEPTADA", "RECHAZADA", "RETIRADA"]
    propuesta_por_mi: bool


class MarketplaceCompanyRequestAppointment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    fecha_inicio: datetime
    fecha_fin: datetime
    zona_horaria: str
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]
    estado: Literal["PROGRAMADA", "CONFIRMADA", "COMPLETADA", "CANCELADA"]
    enlace_reunion: str | None
    ubicacion: str | None
    reprogramacion_pendiente: MarketplaceRescheduleProposal | None


class MarketplaceProfessionalContact(BaseModel):
    model_config = ConfigDict(extra="forbid")

    correo: str | None
    telefono: str | None


class MarketplaceRequestProfessional(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    nombres: str
    apellidos: str
    profesion: str
    area_especializacion: str
    zona_horaria: str


class MarketplaceRequestService(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID | None
    nombre: str | None
    descripcion: str | None
    duracion_estimada_minutos: int | None
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None


class MarketplaceCompanyRequestPayment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    estado: Literal["PENDIENTE", "APROBADO", "RECHAZADO", "REEMBOLSADO"]
    monto: Decimal
    moneda: Literal["USD"]
    proveedor: str
    fecha_intento: datetime
    fecha_confirmacion: datetime | None
    comision_porcentaje: Decimal
    comision: Decimal
    neto_profesional: Decimal


class MarketplaceCompanyReviewCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    calificacion: int = Field(ge=1, le=5)
    comentario: str | None = Field(default=None, max_length=2000)

    @field_validator("comentario")
    @classmethod
    def normalize_comment(cls, value: str | None) -> str | None:
        normalized = value.strip() if value is not None else None
        return normalized or None


class MarketplaceCompanyReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    calificacion: int
    comentario: str | None
    estado: Literal["PUBLICADA", "OCULTA"]
    created_at: datetime


class MarketplaceCompanyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    estado: MarketplaceRequestState
    fecha_preferida: date | None
    hora_preferida: time | None
    descripcion: str
    monto_cotizado: Decimal | None
    moneda: Literal["USD"]
    # La DB los admite NULL (solicitudes del flujo colaborador y datos heredados).
    hold_expira_at: datetime | None
    respuesta_expira_at: datetime | None
    hold_vigente: bool
    conflicto_horario: bool
    created_at: datetime
    fecha_respuesta: datetime | None
    motivo_rechazo: str | None
    motivo_cancelacion: str | None
    contacto_liberado_at: datetime | None
    profesional: MarketplaceRequestProfessional
    servicio: MarketplaceRequestService
    pago: MarketplaceCompanyRequestPayment | None
    cita: MarketplaceCompanyRequestAppointment | None
    contacto_profesional: MarketplaceProfessionalContact | None
    resena: MarketplaceCompanyReview | None


class MarketplaceCompanyRequestsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[MarketplaceCompanyRequest]
    total: int
    page: int
    page_size: int
    total_pages: int
