"""Contratos de catálogos y validación para el onboarding de empresa."""

import re
from datetime import date
from decimal import Decimal
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

_BARE_DOMAIN = re.compile(
    r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)+(?:/\S*)?$"
)


def _validate_business_email(value: object) -> object:
    if value is None or not isinstance(value, str):
        return value
    try:
        return validate_email(value.strip(), check_deliverability=False).normalized
    except EmailNotValidError as exc:
        raise ValueError("Ingresa un correo electrónico válido.") from exc


def normalize_company_website(value: str | None) -> str | None:
    """Solo URLs web: el sitio se muestra como enlace, también al Admin (PROD-18).

    Rechaza `javascript:`, `data:` y cualquier esquema distinto de http(s),
    credenciales embebidas y URLs relativas al protocolo. Un dominio sin esquema
    (`acme.ec`) se completa con `https://`.
    """

    if value is None or not value.strip():
        return None
    candidate = value.strip()
    if "://" not in candidate:
        if candidate.startswith("/") or ".." in candidate or not _BARE_DOMAIN.match(candidate):
            raise ValueError("Ingresa un sitio web válido (por ejemplo https://tuempresa.ec).")
        candidate = f"https://{candidate}"
    try:
        parsed = urlsplit(candidate)
        host = parsed.hostname
    except ValueError as exc:
        raise ValueError("Ingresa un sitio web válido (por ejemplo https://tuempresa.ec).") from exc
    if (
        parsed.scheme.lower() not in ("http", "https")
        or not host
        or parsed.username is not None
        or parsed.password is not None
        or any(ch.isspace() for ch in candidate)
    ):
        raise ValueError("Ingresa un sitio web válido (por ejemplo https://tuempresa.ec).")
    return candidate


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
    ventas_anuales: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    periodo_ventas_anuales: int | None = Field(default=None, ge=2000, le=2100)
    lleva_contabilidad: bool
    agente_retencion: bool
    correo_empresarial: EmailStr
    telefono_empresarial: str = Field(min_length=1, max_length=30)
    sitio_web: str | None = Field(default=None, max_length=2048)
    representante: LegalRepresentativeRequest
    provincia: str = Field(min_length=1, max_length=100)
    ciudad: str = Field(min_length=1, max_length=100)
    direccion: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def _sales_and_period_are_paired(self) -> "CompanyRegistrationRequest":
        if (self.ventas_anuales is None) != (self.periodo_ventas_anuales is None):
            raise ValueError("Indica el valor y el año de las ventas anuales, o deja ambos vacíos.")
        return self

    @field_validator("correo_empresarial", mode="before")
    @classmethod
    def _business_email_is_valid_in_spanish(cls, value: object) -> object:
        return _validate_business_email(value)

    @field_validator("sitio_web", mode="before")
    @classmethod
    def _website_is_a_web_url(cls, value: object) -> object:
        return normalize_company_website(value) if isinstance(value, str) else value


class CompanyRegistrationResponse(BaseModel):
    id: UUID
    ruc: str
    razon_social: str
    nombre_comercial: str
    estado: str
    regimen_tributario: Literal["GENERAL", "RIMPE_EMPRENDEDOR", "RIMPE_NEGOCIO_POPULAR"]
    tamano_empresa: Literal["MICRO", "PEQUENA", "MEDIANA", "GRANDE"]
    ventas_anuales: Decimal | None
    periodo_ventas_anuales: int | None
    fuente_clasificacion_tamano: Literal["VENTAS_ANUALES_DECLARADAS", "PERSONAL_REGISTRADO"]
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
    tamano_empresa: Literal["MICRO", "PEQUENA", "MEDIANA", "GRANDE"]
    ventas_anuales: Decimal | None
    periodo_ventas_anuales: int | None
    fuente_clasificacion_tamano: Literal["VENTAS_ANUALES_DECLARADAS", "PERSONAL_REGISTRADO"]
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
    ventas_anuales: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    periodo_ventas_anuales: int | None = Field(default=None, ge=2000, le=2100)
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

    @field_validator("sitio_web", mode="before")
    @classmethod
    def _website_is_a_web_url(cls, value: object) -> object:
        return normalize_company_website(value) if isinstance(value, str) else value

    @field_validator("correo_empresarial", mode="before")
    @classmethod
    def _business_email_is_valid_in_spanish(cls, value: object) -> object:
        return _validate_business_email(value)


class CompanyDemoResponse(BaseModel):
    mode: Literal["TOUR"]
    is_demo: Literal[True]
    read_only: Literal[True]
    dataset: str
    notice: str
