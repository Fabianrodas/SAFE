"""Effective dated parameters used by server-calculated simulation formulas."""

from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

SBU_CODE = "SIM_SBU_ECUADOR"
SBU_FORMULA_CODE = "SBU_VIGENTE"
RESERVE_FORMULA_CODE = "FONDO_RESERVA_PCT"
RESERVE_MONTHS_FORMULA_CODE = "MESES_FONDO_RESERVA"
RESERVE_RATE = Decimal("8.33")
RESERVE_SOURCE = (
    "https://www.iess.gob.ec/es/sala-de-prensa/-/asset_publisher/4DHq/content/"
    "trabajadores-del-sector-publico-y-privado-tienen-derecho-a-fondo-de-reserva/10174"
)


def _numeric_parameter(value: Any) -> Decimal | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, dict):
        value = value.get("valor", value.get("value"))
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return number if number.is_finite() and number > 0 else None


async def get_current_sbu(session: AsyncSession) -> dict[str, Any] | None:
    """Read the single active SBU version effective on the database's current date."""
    row = (
        (
            await session.execute(
                text(
                    "SELECT parametro_normativo_id,codigo,nombre,valor #>> '{}' AS valor,"
                    "unidad,fuente,vigente_desde,vigente_hasta "
                    "FROM public.parametro_normativo WHERE codigo=:code AND activo "
                    "AND (vigente_desde IS NULL OR vigente_desde<="
                    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date) "
                    "AND (vigente_hasta IS NULL OR vigente_hasta>="
                    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date) "
                    "ORDER BY vigente_desde DESC NULLS LAST LIMIT 1"
                ),
                {"code": SBU_CODE},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        return None
    value = _numeric_parameter(row["valor"])
    if (
        value is None
        or row["unidad"] != "USD"
        or not row["fuente"]
        or row["vigente_desde"] is None
        or row["vigente_hasta"] is None
    ):
        return None
    return {
        "id": row["parametro_normativo_id"],
        "codigo": SBU_FORMULA_CODE,
        "nombre": "Salario básico unificado",
        "valor": value,
        "unidad": row["unidad"],
        "fuente": row["fuente"],
        "vigente_desde": row["vigente_desde"],
        "vigente_hasta": row["vigente_hasta"],
    }


def public_parameter(parameter: dict[str, Any]) -> dict[str, Any]:
    return {
        "codigo": parameter["codigo"],
        "nombre": parameter["nombre"],
        "valor": format(parameter["valor"], "f"),
        "unidad": parameter["unidad"],
        "fuente": parameter["fuente"],
        "vigente_desde": parameter["vigente_desde"].isoformat()
        if parameter["vigente_desde"]
        else None,
        "vigente_hasta": parameter["vigente_hasta"].isoformat()
        if parameter["vigente_hasta"]
        else None,
    }
