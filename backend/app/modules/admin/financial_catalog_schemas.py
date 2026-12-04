"""Strict write contracts for the administrator's financial catalog."""

import json
from datetime import date
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

FinancialBlock = Literal[
    "ACTIVO",
    "PASIVO",
    "PATRIMONIO",
    "INGRESO",
    "COSTO",
    "GASTO",
    "FLUJO_EFECTIVO",
    "COMPLEMENTARIO",
]
FinancialDataType = Literal["NUMERICO", "TEXTO", "PORCENTAJE", "ENTERO"]
IndicatorFactor = Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
CompanySize = Literal["MICRO", "PEQUENA", "MEDIANA", "GRANDE"]
MAX_FINANCIAL_VALIDATION_RULE_BYTES = 8_000


class _FinancialWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class AdminFinancialConceptWrite(_FinancialWrite):
    codigo: str = Field(min_length=2, max_length=40, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    nombre: str = Field(min_length=1, max_length=160)
    bloque: FinancialBlock
    descripcion: str | None = Field(default=None, max_length=2000)
    tipo_dato: FinancialDataType
    unidad: str | None = Field(default=None, max_length=30)
    es_universal: bool = False
    obligatorio: bool = False
    regla_validacion: dict[str, Any] = Field(default_factory=dict)
    orden_visualizacion: int = Field(default=0, ge=0, le=10000)
    activo: bool = True

    @field_validator("regla_validacion")
    @classmethod
    def validation_rules_are_bounded(cls, value: dict[str, Any]) -> dict[str, Any]:
        try:
            encoded = json.dumps(
                value,
                ensure_ascii=False,
                allow_nan=False,
                separators=(",", ":"),
            ).encode("utf-8")
        except (TypeError, ValueError) as exc:
            raise ValueError("La regla de validación debe ser JSON válido y finito.") from exc
        if len(encoded) > MAX_FINANCIAL_VALIDATION_RULE_BYTES:
            raise ValueError("La regla de validación supera el tamaño permitido.")
        return value


class AdminFinancialClusterConceptWrite(_FinancialWrite):
    cluster_id: UUID
    concepto_financiero_id: UUID
    obligatorio: bool = False


class AdminFinancialMagnitudeWrite(_FinancialWrite):
    cluster_id: UUID | None = None
    codigo: str = Field(min_length=2, max_length=40, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    nombre: str = Field(min_length=1, max_length=160)
    expresion: str = Field(min_length=1, max_length=512)
    version: str = Field(default="1.0", min_length=1, max_length=30, pattern=r"^\d+(?:\.\d+)*$")
    descripcion: str | None = Field(default=None, max_length=2000)
    activo: bool = True


class AdminFinancialIndicatorWrite(_FinancialWrite):
    codigo: str = Field(min_length=2, max_length=40, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    factor: IndicatorFactor
    nombre: str = Field(min_length=1, max_length=180)
    descripcion: str | None = Field(default=None, max_length=2000)
    formula: str = Field(min_length=1, max_length=512)
    interpretacion: str | None = Field(default=None, max_length=2000)
    unidad: str | None = Field(default=None, max_length=30)
    fuente: str | None = Field(default=None, max_length=2000)
    fase: str = Field(default="MVP", min_length=1, max_length=20)
    version_formula: str = Field(
        default="1.0", min_length=1, max_length=30, pattern=r"^\d+(?:\.\d+)*$"
    )
    peso_salud_financiera: Decimal | None = Field(default=None, ge=0, le=1)
    umbral_bueno: Decimal | None = None
    umbral_regular: Decimal | None = None
    mejor_si_mayor: bool | None = None
    activo: bool = True

    @model_validator(mode="after")
    def thresholds_are_coherent(self) -> "AdminFinancialIndicatorWrite":
        thresholds = (self.umbral_bueno, self.umbral_regular, self.mejor_si_mayor)
        if any(value is not None for value in thresholds) and any(
            value is None for value in thresholds
        ):
            raise ValueError("Configura ambos umbrales y la dirección, o deja los tres vacíos.")
        if self.umbral_bueno is not None and self.umbral_regular is not None:
            if self.mejor_si_mayor is None:
                raise ValueError("Indica si un valor mayor o menor se considera mejor.")
            ordered = (
                self.umbral_bueno >= self.umbral_regular
                if self.mejor_si_mayor
                else self.umbral_bueno <= self.umbral_regular
            )
            if not ordered:
                raise ValueError("Los umbrales no corresponden a la dirección del indicador.")
        return self


class AdminFinancialClusterIndicatorWrite(_FinancialWrite):
    cluster_id: UUID
    indicador_id: UUID
    es_principal: bool = False
    activo: bool = True


class AdminFinancialBenchmarkWrite(_FinancialWrite):
    indicador_id: UUID
    cluster_id: UUID
    banda_tamano: CompanySize
    periodo_referencia: date
    fuente: str = Field(min_length=1, max_length=2000)
    cantidad_muestra: int = Field(gt=0, le=2_147_483_647)
    percentil_10: Decimal
    percentil_25: Decimal
    percentil_50: Decimal
    percentil_75: Decimal
    percentil_90: Decimal
    vigente_desde: date | None = None
    vigente_hasta: date | None = None
    activo: bool = True

    @field_validator("fuente")
    @classmethod
    def source_is_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("La fuente del benchmark es obligatoria.")
        return value.strip()

    @model_validator(mode="after")
    def percentiles_and_dates_are_ordered(self) -> "AdminFinancialBenchmarkWrite":
        values = (
            self.percentil_10,
            self.percentil_25,
            self.percentil_50,
            self.percentil_75,
            self.percentil_90,
        )
        if any(left > right for left, right in zip(values, values[1:], strict=False)):
            raise ValueError("Los percentiles deben estar ordenados de P10 a P90.")
        if (
            self.vigente_desde is not None
            and self.vigente_hasta is not None
            and self.vigente_hasta < self.vigente_desde
        ):
            raise ValueError("La fecha final no puede preceder a la fecha inicial.")
        return self
