"""Request schemas for administrative plan management."""

from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StrictInt


class AdminPlanWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    codigo: str = Field(min_length=2, max_length=50)
    nombre: str = Field(min_length=1, max_length=120)
    descripcion: str | None = None
    precio_mensual: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]
    moneda: str = Field(min_length=3, max_length=3)
    dias_prueba: int = Field(ge=0)
    nivel_soporte: str | None = Field(default=None, max_length=40)
    renovacion_automatica_default: bool
    orden_visualizacion: int = Field(ge=0)
    activo: bool
    disponible_venta: bool
    modules: list[str] = Field(max_length=60)
    limits: dict[str, StrictInt]
