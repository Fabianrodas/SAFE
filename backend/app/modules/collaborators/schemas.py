"""Public contracts for the authenticated collaborator profile."""

from datetime import time
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class SpecialtyCatalogItem(BaseModel):
    id: UUID
    codigo: str
    nombre: str
    categoria: str | None


class CollaboratorSpecialtyResponse(BaseModel):
    especialidad_id: UUID
    codigo: str
    nombre: str
    categoria: str | None
    activo_catalogo: bool
    es_principal: bool
    anios_experiencia: int | None


class CollaboratorSpecialtyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    especialidad_id: UUID
    es_principal: bool = Field(strict=True)
    anios_experiencia: int | None = Field(default=None, strict=True, ge=0, le=120)


class CollaboratorScheduleResponse(BaseModel):
    id: UUID
    colaborador_id: UUID
    dia_semana: int
    hora_inicio: time
    hora_fin: time
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None
    activo: bool


class CollaboratorProfileResponse(BaseModel):
    id: UUID
    nombres: str
    apellidos: str
    correo: str
    telefono: str | None
    pais: str | None
    ciudad: str | None
    area_especializacion: str
    profesion: str
    trabajo_actual: str | None
    descripcion_profesional: str
    modalidad_atencion: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]
    pais_atencion: str | None
    ciudad_atencion: str | None
    zona_horaria: str
    tarifa_referencial: Decimal | None
    anios_experiencia: int | None
    cv_presente: bool
    cv_visible: bool
    estado_disponibilidad: Literal["DISPONIBLE", "NO_DISPONIBLE"]
    numero_licencia: str | None
    entidad_emisora: str | None
    credencial_presente: bool
    disponibilidad_version: int
    horarios_disponibilidad: list[CollaboratorScheduleResponse]
    especialidades: list[CollaboratorSpecialtyResponse]
    catalogo_especialidades: list[SpecialtyCatalogItem]


class CollaboratorScheduleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID | None = None
    dia_semana: int = Field(strict=True, ge=1, le=7)
    hora_inicio: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    hora_fin: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None

    @model_validator(mode="after")
    def finish_follows_start(self) -> "CollaboratorScheduleRequest":
        if self.hora_fin <= self.hora_inicio:
            raise ValueError("La hora de fin debe ser posterior a la hora de inicio.")
        return self


class CollaboratorProfilePatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombres: str | None = Field(default=None, min_length=1, max_length=100)
    apellidos: str | None = Field(default=None, min_length=1, max_length=100)
    telefono: str | None = Field(default=None, min_length=1, max_length=30)
    pais: str | None = Field(default=None, min_length=1, max_length=80)
    ciudad: str | None = Field(default=None, min_length=1, max_length=100)
    area_especializacion: str | None = Field(default=None, min_length=1, max_length=120)
    profesion: str | None = Field(default=None, min_length=1, max_length=120)
    trabajo_actual: str | None = Field(default=None, min_length=1, max_length=180)
    descripcion_profesional: str | None = Field(default=None, min_length=1, max_length=5000)
    modalidad_atencion: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None = None
    pais_atencion: str | None = Field(default=None, min_length=1, max_length=80)
    ciudad_atencion: str | None = Field(default=None, min_length=1, max_length=100)
    zona_horaria: str | None = Field(default=None, min_length=1, max_length=50)
    tarifa_referencial: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=18, decimal_places=2
    )
    anios_experiencia: int | None = Field(default=None, ge=0, le=120)
    estado_disponibilidad: Literal["DISPONIBLE", "NO_DISPONIBLE"] | None = None
    numero_licencia: str | None = Field(default=None, min_length=1, max_length=100)
    entidad_emisora: str | None = Field(default=None, min_length=1, max_length=180)
    especialidades: list[CollaboratorSpecialtyRequest] | None = Field(
        default=None, min_length=1, max_length=50
    )
    disponibilidad_version: int | None = Field(default=None, strict=True, ge=0)
    horarios_disponibilidad: list[CollaboratorScheduleRequest] | None = Field(
        default=None, max_length=100
    )

    @field_validator("nombres", "apellidos", mode="before")
    @classmethod
    def trim_required_personal_fields(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator(
        "telefono",
        "pais",
        "ciudad",
        "area_especializacion",
        "profesion",
        "trabajo_actual",
        "descripcion_profesional",
        "pais_atencion",
        "ciudad_atencion",
        "zona_horaria",
        "numero_licencia",
        "entidad_emisora",
        mode="before",
    )
    @classmethod
    def trim_text_fields(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_patch(self) -> "CollaboratorProfilePatchRequest":
        if not self.model_fields_set:
            raise ValueError("Envía al menos un dato editable para actualizar.")
        non_nullable = {
            "nombres",
            "apellidos",
            "area_especializacion",
            "profesion",
            "descripcion_profesional",
            "modalidad_atencion",
            "zona_horaria",
            "especialidades",
            "horarios_disponibilidad",
        }
        for field in self.model_fields_set.intersection(non_nullable):
            if getattr(self, field) is None:
                raise ValueError(f"El campo {field} no admite null.")
        if self.especialidades is not None:
            identities = [item.especialidad_id for item in self.especialidades]
            if len(set(identities)) != len(identities):
                raise ValueError("No puedes repetir la misma especialidad.")
            if sum(item.es_principal for item in self.especialidades) != 1:
                raise ValueError("Debes marcar exactamente una especialidad principal.")
        availability_fields = {"modalidad_atencion", "zona_horaria", "horarios_disponibilidad"}
        if availability_fields.intersection(self.model_fields_set):
            if self.disponibilidad_version is None:
                raise ValueError("Envía la versión actual de disponibilidad.")
        elif self.disponibilidad_version is not None:
            raise ValueError("La versión solo se envía al editar disponibilidad.")
        if self.horarios_disponibilidad is not None:
            identities = [item.id for item in self.horarios_disponibilidad if item.id is not None]
            if len(set(identities)) != len(identities):
                raise ValueError("No puedes repetir un bloque de horario.")
        return self
