"""Catálogos de onboarding y validación estructural conservadora del RUC."""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.companies.schemas import (
    CompanyOnboardingCatalogResponse,
    CorporateStructureOption,
    EconomicActivityOption,
    TaxpayerTypeOption,
)

_STRUCTURES = text(
    """SELECT estructura_societaria_id, codigo, nombre, tipo_persona::text AS tipo_persona
       FROM public.estructura_societaria WHERE activo=true ORDER BY nombre, codigo"""
)
_ACTIVITIES = text(
    """SELECT actividad_economica_id, codigo_ciiu, nombre, sector, categoria
       FROM public.actividad_economica WHERE activo=true ORDER BY codigo_ciiu"""
)
_TAXPAYER_TYPES = text(
    """SELECT tipo_contribuyente_id, codigo, nombre, tipo_persona::text AS tipo_persona,
              regimen_tributario
       FROM public.tipo_contribuyente WHERE activo=true ORDER BY nombre, codigo"""
)
_PROVINCES = (
    "Azuay",
    "Bolívar",
    "Cañar",
    "Carchi",
    "Chimborazo",
    "Cotopaxi",
    "El Oro",
    "Esmeraldas",
    "Galápagos",
    "Guayas",
    "Imbabura",
    "Loja",
    "Los Ríos",
    "Manabí",
    "Morona Santiago",
    "Napo",
    "Orellana",
    "Pastaza",
    "Pichincha",
    "Santa Elena",
    "Santo Domingo de los Tsáchilas",
    "Sucumbíos",
    "Tungurahua",
    "Zamora Chinchipe",
)


async def get_company_onboarding_catalogs(
    session: AsyncSession,
) -> CompanyOnboardingCatalogResponse:
    structures = (await session.execute(_STRUCTURES)).mappings().all()
    activities = (await session.execute(_ACTIVITIES)).mappings().all()
    taxpayer_types = (await session.execute(_TAXPAYER_TYPES)).mappings().all()
    return CompanyOnboardingCatalogResponse(
        tipos_persona=[
            {"codigo": "NATURAL", "nombre": "Persona Natural"},
            {"codigo": "JURIDICA", "nombre": "Persona Jurídica"},
        ],
        regimenes_tributarios=_tax_regimes(taxpayer_types),
        actividades_economicas=[
            EconomicActivityOption(
                id=row["actividad_economica_id"],
                codigo=row["codigo_ciiu"],
                nombre=row["nombre"],
                sector=row["sector"],
                categoria=row["categoria"],
            )
            for row in activities
        ],
        estructuras_societarias=[
            CorporateStructureOption(
                id=row["estructura_societaria_id"],
                codigo=row["codigo"],
                nombre=row["nombre"],
                tipo_persona=row["tipo_persona"],
            )
            for row in structures
        ],
        tipos_contribuyente=[
            TaxpayerTypeOption(
                id=row["tipo_contribuyente_id"],
                codigo=row["codigo"],
                nombre=row["nombre"],
                tipo_persona=row["tipo_persona"],
                regimen_tributario=row["regimen_tributario"],
            )
            for row in taxpayer_types
        ],
        provincias=list(_PROVINCES),
        opciones_booleanas=[{"valor": True, "nombre": "Sí"}, {"valor": False, "nombre": "No"}],
    )


def _tax_regimes(
    rows: Sequence[RowMapping],
) -> list[dict[str, str]]:
    labels = {
        "GENERAL": "Régimen General",
        "RIMPE_EMPRENDEDOR": "RIMPE Emprendedor",
        "RIMPE_NEGOCIO_POPULAR": "RIMPE Negocio Popular",
    }
    codes = {
        "RIMPE_EMPRENDEDOR": "RIMPE_EMPRENDEDOR",
        "RIMPE_EMPRENDEDOR_SOCIEDAD": "RIMPE_EMPRENDEDOR",
        "RIMPE_NEGOCIO_POPULAR": "RIMPE_NEGOCIO_POPULAR",
    }
    regimes: set[str] = set()
    for row in rows:
        regime = row["regimen_tributario"]
        if regime is None:
            continue
        code = str(row["codigo"])
        regimes.add(codes.get(code, str(regime)) if regime == "RIMPE" else str(regime))
    return [
        {"codigo": code, "nombre": labels.get(code, code.replace("_", " ").title())}
        for code in sorted(regimes)
    ]


@dataclass(frozen=True)
class RucFormatValidation:
    is_valid: bool
    normalized_ruc: str
    code: str | None = None


def validate_ruc_format(value: str) -> RucFormatValidation:
    """Checks only public SRI format rules; does not assert assignment or status."""
    normalized = value.strip()
    if not re.fullmatch(r"[0-9]{13}", normalized, flags=re.ASCII):
        code = "RUC_LENGTH_INVALID" if len(normalized) != 13 else "RUC_FORMAT_INVALID"
        return RucFormatValidation(False, normalized, code)
    if not normalized.endswith("001"):
        return RucFormatValidation(False, normalized, "RUC_ESTABLISHMENT_INVALID")
    province = int(normalized[:2])
    if not 1 <= province <= len(_PROVINCES):
        return RucFormatValidation(False, normalized, "RUC_PROVINCE_INVALID")
    return RucFormatValidation(True, normalized)
