"""Strict service contracts for collaborator self-service."""

from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ServiceIcon = Literal[
    "analytics", "calculator", "documents", "tax", "legal", "business", "growth", "accounting"
]
ServiceMode = Literal["VIRTUAL", "PRESENCIAL"]


class ServiceCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: str = Field(min_length=1, max_length=160)
    descripcion: str | None = Field(default=None, max_length=5000)
    duracion_estimada_minutos: int = Field(strict=True, ge=1, le=1440)
    tarifa_referencial: Decimal = Field(ge=0, le=Decimal("9999999.99"), decimal_places=2)
    modalidad: ServiceMode
    icon_key: ServiceIcon = "accounting"

    @field_validator("nombre", "descripcion", mode="before")
    @classmethod
    def trim_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class ServicePatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: str | None = Field(default=None, min_length=1, max_length=160)
    descripcion: str | None = Field(default=None, max_length=5000)
    duracion_estimada_minutos: int | None = Field(default=None, strict=True, ge=1, le=1440)
    tarifa_referencial: Decimal | None = Field(
        default=None, ge=0, le=Decimal("9999999.99"), decimal_places=2
    )
    modalidad: ServiceMode | None = None
    icon_key: ServiceIcon | None = None
    activo: bool | None = Field(default=None, strict=True)

    @field_validator("nombre", "descripcion", mode="before")
    @classmethod
    def trim_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_patch(self) -> "ServicePatchRequest":
        if not self.model_fields_set:
            raise ValueError("Envía al menos un dato del servicio.")
        for field in self.model_fields_set - {"descripcion"}:
            if getattr(self, field) is None:
                raise ValueError(f"El campo {field} no admite null.")
        return self


class ServiceResponse(BaseModel):
    id: UUID
    colaborador_id: UUID
    nombre: str
    descripcion: str | None
    duracion_estimada_minutos: int | None
    tarifa_referencial: Decimal
    moneda: Literal["USD"]
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]
    icon_key: ServiceIcon
    activo: bool


class ServicesPageResponse(BaseModel):
    items: list[ServiceResponse]
    total: int
    page: int
    page_size: int
