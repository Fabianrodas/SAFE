"""Strict write contracts for the administrative master catalogs."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class _MasterWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class AdminClusterWrite(_MasterWrite):
    codigo: str = Field(min_length=2, max_length=50, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    nombre: str = Field(min_length=1, max_length=120)
    descripcion: str | None = None
    activo: bool = True


class AdminActivityWrite(_MasterWrite):
    codigo_ciiu: str = Field(min_length=1, max_length=20)
    nombre: str = Field(min_length=1, max_length=180)
    descripcion: str | None = None
    sector: str | None = Field(default=None, max_length=120)
    categoria: str | None = Field(default=None, max_length=120)
    cluster_predeterminado_id: UUID | None = None
    activo: bool = True


class AdminStructureWrite(_MasterWrite):
    codigo: str = Field(min_length=1, max_length=50)
    nombre: str = Field(min_length=1, max_length=120)
    descripcion: str | None = None
    tipo_persona: Literal["NATURAL", "JURIDICA"]
    activo: bool = True


class AdminTaxpayerTypeWrite(_MasterWrite):
    codigo: str = Field(min_length=1, max_length=50)
    nombre: str = Field(min_length=1, max_length=120)
    descripcion: str | None = None
    tipo_persona: Literal["NATURAL", "JURIDICA"]
    regimen_tributario: str = Field(min_length=1, max_length=50)
    obligado_contabilidad: bool = False
    contribuyente_especial: bool = False
    agente_retencion: bool = False
    gran_contribuyente: bool = False
    declara_iva: bool = True
    periodicidad_iva: Literal["NO_APLICA", "MENSUAL", "SEMESTRAL", "ANUAL"] = "MENSUAL"
    declara_renta: bool = True
    emite_factura: bool = True
    activo: bool = True


class AdminSpecialtyWrite(_MasterWrite):
    codigo: str = Field(min_length=1, max_length=60)
    nombre: str = Field(min_length=1, max_length=140)
    categoria: str | None = Field(default=None, max_length=80)
    descripcion: str | None = None
    activo: bool = True


MasterCollection = Literal["clusters", "activities", "structures", "taxpayer-types", "specialties"]
MasterWrite = (
    AdminClusterWrite
    | AdminActivityWrite
    | AdminStructureWrite
    | AdminTaxpayerTypeWrite
    | AdminSpecialtyWrite
)
