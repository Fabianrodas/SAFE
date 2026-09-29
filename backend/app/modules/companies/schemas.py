"""Contratos de catálogos y validación para el onboarding de empresa."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class PersonTypeOption(BaseModel):
    codigo: str
    nombre: str


class RegimeOption(BaseModel):
    codigo: str
    nombre: str


class EconomicActivityOption(BaseModel):
    id: UUID
    codigo: str
    nombre: str
    sector: str | None
    categoria: str | None


class CorporateStructureOption(BaseModel):
    id: UUID
    codigo: str
    nombre: str
    tipo_persona: str


class TaxpayerTypeOption(BaseModel):
    id: UUID
    codigo: str
    nombre: str
    tipo_persona: str
    regimen_tributario: str


class BooleanOption(BaseModel):
    valor: bool
    nombre: str


class CompanyOnboardingCatalogResponse(BaseModel):
    tipos_persona: list[PersonTypeOption]
    regimenes_tributarios: list[RegimeOption]
    actividades_economicas: list[EconomicActivityOption]
    estructuras_societarias: list[CorporateStructureOption]
    tipos_contribuyente: list[TaxpayerTypeOption]
    provincias: list[str]
    opciones_booleanas: list[BooleanOption]


class RucFormatValidationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ruc: str = Field(min_length=1, max_length=32)


class RucFormatValidationResponse(BaseModel):
    is_valid: bool
    normalized_ruc: str
    validation_level: str = "FORMATO"
    code: str | None = None
    message: str
