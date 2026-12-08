"""Public professional application contracts."""

from __future__ import annotations

from datetime import time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class ProfessionalApplicationForm(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nombres: str = Field(min_length=1, max_length=100)
    apellidos: str = Field(min_length=1, max_length=100)
    correo: EmailStr
    telefono: str = Field(min_length=7, max_length=30, pattern=r"^[0-9+(). -]+$")
    pais: str | None = Field(default=None, max_length=80)
    ciudad: str | None = Field(default=None, max_length=100)
    area_especializacion: str = Field(min_length=1, max_length=120)
    especialidad_principal: str | None = Field(default=None, max_length=120)
    trabajo_actual: str | None = Field(default=None, max_length=180)
    numero_licencia: str | None = Field(default=None, max_length=100)
    entidad_emisora: str | None = Field(default=None, max_length=180)
    como_llego_safe: str | None = Field(default=None, max_length=120)
    descripcion_profesional: str = Field(min_length=1, max_length=5000)
    modalidad_atencion: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]
    tarifa_referencial: Decimal | None = Field(
        default=None, ge=0, le=Decimal("9999999999999999.99")
    )
    dias_disponibles: list[int] = Field(default_factory=list, max_length=7)
    hora_inicio_referencial: time | None = None
    hora_fin_referencial: time | None = None
    acepta_validacion: bool
    acepta_terminos: bool

    @field_validator("dias_disponibles")
    @classmethod
    def validate_weekdays(cls, value: list[int]) -> list[int]:
        if len(set(value)) != len(value) or any(day < 1 or day > 7 for day in value):
            raise ValueError("Los días disponibles deben ser únicos y estar entre 1 y 7.")
        return sorted(value)

    @model_validator(mode="after")
    def validate_submission(self) -> ProfessionalApplicationForm:
        if not self.acepta_validacion or not self.acepta_terminos:
            raise ValueError("Se requiere aceptar la validación y los términos.")
        if (self.hora_inicio_referencial is None) != (self.hora_fin_referencial is None):
            raise ValueError("El horario referencial requiere hora inicial y final.")
        if (
            self.hora_inicio_referencial is not None
            and self.hora_fin_referencial is not None
            and self.hora_fin_referencial <= self.hora_inicio_referencial
        ):
            raise ValueError("La hora final debe ser posterior a la inicial.")
        return self


class ProfessionalApplicationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Recibo idéntico para postulaciones nuevas y repetidas: no revela si el correo
    # ya tenía una postulación ni en qué estado está.
    estado: Literal["RECIBIDA"] = "RECIBIDA"
