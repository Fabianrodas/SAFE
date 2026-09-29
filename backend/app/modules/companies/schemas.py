"""Contratos de catálogos y validación para el onboarding de empresa."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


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


class LegalRepresentativeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nombre: str = Field(min_length=1, max_length=180)
    cedula: str = Field(pattern=r"^[0-9]{10}$")


class CompanyRegistrationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ruc: str = Field(pattern=r"^[0-9]{13}$")
    razon_social: str = Field(min_length=1, max_length=180)
    nombre_comercial: str = Field(min_length=1, max_length=180)
    tipo_persona: Literal["NATURAL", "JURIDICA"]
    estructura_societaria_id: UUID
    regimen_tributario: str = Field(min_length=1, max_length=50)
    actividad_economica_id: UUID
    fecha_constitucion: date
    numero_empleados: int = Field(ge=0, le=10_000_000)
    lleva_contabilidad: bool
    agente_retencion: bool
    correo_empresarial: EmailStr
    telefono_empresarial: str = Field(min_length=1, max_length=30)
    sitio_web: str | None = Field(default=None, max_length=2048)
    representante: LegalRepresentativeRequest
    provincia: str = Field(min_length=1, max_length=100)
    ciudad: str = Field(min_length=1, max_length=100)
    direccion: str = Field(min_length=1, max_length=2000)


class CompanyRegistrationResponse(BaseModel):
    id: UUID
    ruc: str
    razon_social: str
    nombre_comercial: str
    estado: str
    tamano_empresa: str
    etapa_negocio: str
    created_at: date
    representante: dict[str, str]
    active_company_id: UUID


class CompanyRecordResponse(BaseModel):
    id: UUID
    ruc: str
    razon_social: str
    nombre_comercial: str
    tipo_persona: Literal["NATURAL", "JURIDICA"]
    estructura_societaria: str
    estructura_societaria_id: UUID
    actividad_economica_id: UUID
    estado: str
    is_active: bool
    regimen_tributario: str
    actividad_economica_codigo: str
    actividad_economica_nombre: str
    fecha_constitucion: date | None
    numero_empleados: int | None
    tamano_empresa: str
    etapa_negocio: str
    lleva_contabilidad: bool
    agente_retencion: bool
    correo_empresarial: str | None
    telefono_empresarial: str | None
    sitio_web: str | None
    representante: dict[str, str]
    provincia: str | None
    ciudad: str | None
    direccion: str | None
    created_at: date


class CompanyPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    razon_social: str | None = Field(default=None, min_length=1, max_length=180)
    nombre_comercial: str | None = Field(default=None, min_length=1, max_length=180)
    estructura_societaria_id: UUID | None = None
    regimen_tributario: str | None = Field(default=None, min_length=1, max_length=50)
    actividad_economica_id: UUID | None = None
    fecha_constitucion: date | None = None
    numero_empleados: int | None = Field(default=None, ge=0, le=10_000_000)
    lleva_contabilidad: bool | None = None
    agente_retencion: bool | None = None
    correo_empresarial: EmailStr | None = None
    telefono_empresarial: str | None = Field(default=None, min_length=1, max_length=30)
    sitio_web: str | None = Field(default=None, max_length=2048)
    representante: LegalRepresentativeRequest | None = None
    provincia: str | None = Field(default=None, min_length=1, max_length=100)
    ciudad: str | None = Field(default=None, min_length=1, max_length=100)
    direccion: str | None = Field(default=None, min_length=1, max_length=2000)
    confirmar_datos_sensibles: bool = False


class CompanyDemoResponse(BaseModel):
    mode: Literal["TOUR"]
    is_demo: Literal[True]
    read_only: Literal[True]
    dataset: str
    notice: str
