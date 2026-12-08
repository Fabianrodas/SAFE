"""Validación de formato del RUC ecuatoriano (reglas públicas del SRI)."""

import re
from dataclasses import dataclass

PROVINCES = (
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
    if not 1 <= province <= len(PROVINCES):
        return RucFormatValidation(False, normalized, "RUC_PROVINCE_INVALID")
    return RucFormatValidation(True, normalized)
