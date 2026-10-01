"""Public contracts for the authenticated collaborator profile."""

from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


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
        }
        for field in self.model_fields_set.intersection(non_nullable):
            if getattr(self, field) is None:
                raise ValueError(f"El campo {field} no admite null.")
        return self
