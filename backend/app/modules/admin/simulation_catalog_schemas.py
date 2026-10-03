"""Strict request contracts for administrator-managed simulation rules."""

from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ScenarioCategory = Literal["FINANCIERO", "TRIBUTARIO", "LABORAL", "SOCIETARIO"]
ScenarioInputType = Literal["NUMERO", "PORCENTAJE", "MONEDA", "FECHA", "TEXTO", "BOOLEANO"]
ScenarioResultType = Literal["NUMERO", "PORCENTAJE", "MONEDA", "TEXTO"]


class _ScenarioWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class AdminSimulationScenarioWrite(_ScenarioWrite):
    codigo: str = Field(min_length=2, max_length=50, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    nombre: str = Field(min_length=1, max_length=180)
    categoria: ScenarioCategory
    descripcion: str | None = Field(default=None, max_length=2000)
    activo: bool = False


class AdminSimulationVariableWrite(_ScenarioWrite):
    escenario_id: UUID
    codigo: str = Field(
        min_length=1,
        max_length=50,
        pattern=r"^[A-Za-z][A-Za-z0-9_]*$",
    )
    nombre: str = Field(min_length=1, max_length=180)
    descripcion: str | None = Field(default=None, max_length=2000)
    tipo_dato: ScenarioInputType
    unidad: str | None = Field(default=None, max_length=30)
    valor_minimo: Decimal | None = Field(default=None, max_digits=18, decimal_places=4)
    valor_maximo: Decimal | None = Field(default=None, max_digits=18, decimal_places=4)
    obligatoria: bool = True
    orden_visualizacion: int = Field(default=0, ge=0, le=10000)
    activo: bool = True

    @field_validator("codigo")
    @classmethod
    def code_is_not_dunder(cls, value: str) -> str:
        if value.startswith("__"):
            raise ValueError("El código no puede comenzar con doble guion bajo.")
        return value

    @model_validator(mode="after")
    def range_is_coherent(self) -> "AdminSimulationVariableWrite":
        if (
            self.valor_minimo is not None
            and self.valor_maximo is not None
            and self.valor_maximo < self.valor_minimo
        ):
            raise ValueError("El valor máximo no puede ser menor que el mínimo.")
        return self


class AdminSimulationResultWrite(_ScenarioWrite):
    escenario_id: UUID
    codigo: str = Field(
        min_length=1,
        max_length=60,
        pattern=r"^[A-Za-z][A-Za-z0-9_]*$",
    )
    nombre: str = Field(min_length=1, max_length=180)
    descripcion: str | None = Field(default=None, max_length=2000)
    formula: str = Field(min_length=1, max_length=512)
    tipo_resultado: ScenarioResultType
    unidad: str | None = Field(default=None, max_length=30)
    orden_visualizacion: int = Field(default=0, ge=0, le=10000)
    activo: bool = True

    @field_validator("codigo")
    @classmethod
    def code_is_not_dunder(cls, value: str) -> str:
        if value.startswith("__"):
            raise ValueError("El código no puede comenzar con doble guion bajo.")
        return value
