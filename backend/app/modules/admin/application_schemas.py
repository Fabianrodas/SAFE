"""Safe ADMIN projections and command contracts for professional applications."""

from datetime import datetime, time
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

ApplicationState = Literal["PENDIENTE", "EN_REVISION", "APROBADA", "RECHAZADA"]
ApplicationListOrder = Literal["prioridad", "recientes"]
ReviewTargetState = Literal["EN_REVISION", "APROBADA", "RECHAZADA"]
ApplicationFileKind = Literal["CV", "CREDENCIAL", "FOTO"]


class AdminApplicationListItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    nombres: str
    apellidos: str
    correo: str
    area_especializacion: str
    estado: ApplicationState
    created_at: datetime
    reviewed_at: datetime | None
    tiene_cv: bool
    tiene_credencial: bool


class AdminApplicationsPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AdminApplicationListItem]
    page: int
    page_size: int
    total: int
    total_pages: int


class AdminApplicationAttachment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tipo: ApplicationFileKind
    nombre: str
    content_type: str
    size_bytes: int
    scan_status: str
    descarga: str


class AdminApplicationDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    nombres: str
    apellidos: str
    correo: str
    telefono: str
    pais: str | None
    ciudad: str | None
    area_especializacion: str
    especialidad_principal: str | None
    trabajo_actual: str | None
    numero_licencia: str | None
    entidad_emisora: str | None
    como_llego_safe: str | None
    codigo_invitacion: str | None
    descripcion_profesional: str
    modalidad_atencion: str
    tarifa_referencial: Decimal | None
    dias_disponibles: list[int]
    hora_inicio_referencial: time | None
    hora_fin_referencial: time | None
    estado: ApplicationState
    created_at: datetime
    reviewed_at: datetime | None
    motivo_rechazo: str | None
    reviewed_by: UUID | None
    evidencia_revision: str | None
    acepta_terminos: bool
    acepta_validacion: bool
    archivos: list[AdminApplicationAttachment]
    activation_pending: bool = False


class AdminApplicationReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    estado: ReviewTargetState
    motivo_rechazo: str | None = Field(default=None, max_length=1000)
    evidencia_revision: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_review_payload(self) -> "AdminApplicationReviewRequest":
        if self.estado == "RECHAZADA":
            if not self.motivo_rechazo:
                raise ValueError("El rechazo requiere un motivo.")
            if self.evidencia_revision is not None:
                raise ValueError("La evidencia de credenciales solo se registra al aprobar.")
        elif self.motivo_rechazo is not None:
            raise ValueError("El motivo solo se usa para rechazar.")

        if self.estado == "APROBADA":
            if self.evidencia_revision is None or len(self.evidencia_revision) < 10:
                raise ValueError("La aprobación requiere evidencia de revisión manual.")
        elif self.evidencia_revision is not None:
            raise ValueError("La evidencia solo se usa para aprobar.")
        return self


class AdminApplicationReviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    estado: ApplicationState
    reviewed_at: datetime
    activation_delivery: Literal["LOCAL_SINK", "SMTP_REQUESTED", "NOT_APPLICABLE"]
    decision_notice_delivery: Literal[
        "LOCAL_SINK", "SMTP_REQUESTED", "NOT_AVAILABLE", "NOT_APPLICABLE"
    ]


class AdminApplicationActivationResendResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    activation_delivery: Literal["LOCAL_SINK", "SMTP_REQUESTED"]
