"""Safe read contracts for the authenticated collaborator's Marketplace requests."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.marketplace.schemas import MarketplaceRescheduleProposal

CollaboratorRequestState = Literal[
    "ENVIADA",
    "ACEPTADA",
    "RECHAZADA",
    "CONTACTO_LIBERADO",
    "FINALIZADA",
    "CANCELADA",
    "CADUCADA",
]


class CollaboratorRequestAcceptRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    enlace_reunion: str | None = Field(default=None, max_length=2048)
    ubicacion: str | None = Field(default=None, max_length=500)

    @field_validator("enlace_reunion")
    @classmethod
    def require_secure_meeting_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        try:
            parsed = urlsplit(value)
            _ = parsed.port
        except ValueError as error:
            raise ValueError("Ingresa un enlace HTTPS válido.") from error
        if (
            parsed.scheme.lower() != "https"
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
        ):
            raise ValueError("Ingresa un enlace HTTPS válido sin credenciales.")
        return value


class CollaboratorRequestRejectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    motivo: str = Field(min_length=10, max_length=500)


class CollaboratorRequestCancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    motivo: str = Field(min_length=10, max_length=500)


class CollaboratorRequestContact(BaseModel):
    model_config = ConfigDict(extra="forbid")

    correo: str | None
    telefono: str | None


class CollaboratorRequestCompany(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: str
    contacto: CollaboratorRequestContact | None


class CollaboratorRequestService(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID | None
    nombre: str | None
    descripcion: str | None
    duracion_estimada_minutos: int | None
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None


class CollaboratorRequestAppointment(BaseModel):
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


class CollaboratorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    estado: CollaboratorRequestState
    fecha_preferida: date
    hora_preferida: time
    descripcion: str
    monto_cotizado: Decimal
    moneda: Literal["USD"]
    created_at: datetime
    fecha_respuesta: datetime | None
    respuesta_expira_at: datetime | None
    motivo_rechazo: str | None
    motivo_cancelacion: str | None
    contacto_liberado_at: datetime | None
    conflicto_horario: bool
    empresa: CollaboratorRequestCompany
    servicio: CollaboratorRequestService
    cita: CollaboratorRequestAppointment | None


class CollaboratorRequestsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[CollaboratorRequest]
    total: int
    page: int
    page_size: int
    total_pages: int
