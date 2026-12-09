"""Closed response contracts for the administrative master catalogs."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, RootModel

from app.modules.admin.normative_responses import AdminNormativeAuditResponse


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminClusterResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    descripcion: str | None
    activo: bool
    created_at: datetime
    updated_at: datetime


class AdminActivityResponse(_ClosedResponse):
    id: str
    cluster_predeterminado_id: UUID | None
    codigo_ciiu: str
    nombre: str
    descripcion: str | None
    sector: str | None
    categoria: str | None
    activo: bool
    created_at: datetime
    updated_at: datetime


class AdminStructureResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    descripcion: str | None
    tipo_persona: Literal["NATURAL", "JURIDICA"]
    activo: bool
    created_at: datetime
    updated_at: datetime


class AdminTaxpayerTypeResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    descripcion: str | None
    tipo_persona: Literal["NATURAL", "JURIDICA"]
    regimen_tributario: str
    obligado_contabilidad: bool
    contribuyente_especial: bool
    agente_retencion: bool
    gran_contribuyente: bool
    declara_iva: bool
    periodicidad_iva: Literal["NO_APLICA", "MENSUAL", "SEMESTRAL", "ANUAL"]
    declara_renta: bool
    emite_factura: bool
    activo: bool
    created_at: datetime
    updated_at: datetime


class AdminSpecialtyResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    categoria: str | None
    descripcion: str | None
    activo: bool
    created_at: datetime
    updated_at: datetime
    created_by: UUID | None
    updated_by: UUID | None


class AdminMasterRecordResponse(
    RootModel[
        AdminClusterResponse
        | AdminActivityResponse
        | AdminStructureResponse
        | AdminTaxpayerTypeResponse
        | AdminSpecialtyResponse
    ]
):
    """A record from one of the five typed, closed master collections."""


class AdminMasterCatalogResponse(_ClosedResponse):
    clusters: list[AdminClusterResponse]
    activities: list[AdminActivityResponse]
    structures: list[AdminStructureResponse]
    taxpayer_types: list[AdminTaxpayerTypeResponse]
    specialties: list[AdminSpecialtyResponse]
    audits: list[AdminNormativeAuditResponse]
