"""Safe response contracts for marketplace search."""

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
