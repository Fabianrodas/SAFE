"""Safe response contracts for marketplace search."""

from datetime import date, time
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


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
