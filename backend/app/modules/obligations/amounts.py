"""Conservative monetary estimates for obligations backed by reviewed rules."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, DecimalException
from typing import Any, Literal

from app.modules.finance.indicators import (
    FormulaSyntaxError,
    compile_financial_formula,
    evaluate_formula_with_status,
)
from app.modules.obligations.rules import effective_parameter_row

AmountStatus = Literal[
    "NO_APLICA",
    "SIN_DATOS_PARA_ESTIMAR",
    "PENDIENTE_REVISION",
    "CERO_COMPROBADO",
    "ESTIMADO",
]

_PARAMETER_REFERENCE = re.compile(r"\$\{([A-Z][A-Z0-9_]*)\}")
_PARAMETER_TYPES = {"NUMERO", "PORCENTAJE", "MONTO"}
_STOCK_BLOCKS = {"ACTIVO", "PASIVO", "PATRIMONIO"}
_FLOW_BLOCKS = {"INGRESO", "COSTO", "GASTO", "FLUJO_EFECTIVO"}
_CENT = Decimal("0.01")


@dataclass(frozen=True)
class AmountEstimate:
    """Amount, identified base, provenance and a customer-safe result status."""

    status: AmountStatus
    base: Decimal | None = None
    amount: Decimal | None = None
    trace: dict[str, Any] | None = None


def _months(start: date, end: date) -> list[date]:
    result: list[date] = []
    year, month = start.year, start.month
    while (year, month) <= (end.year, end.month):
        result.append(date(year, month, 1))
        month += 1
        if month == 13:
            year += 1
            month = 1
    return result


def _parameter_decimal(row: dict[str, Any]) -> Decimal | None:
    if row.get("tipo_valor") not in _PARAMETER_TYPES:
        return None
    value = row.get("valor")
    if isinstance(value, bool) or value is None or isinstance(value, (dict, list)):
        return None
    try:
        result = Decimal(str(value))
    except (DecimalException, ValueError):
        return None
    return result if result.is_finite() else None


def calculate_obligation_amount(
    *,
    allowed: bool,
    rule: dict[str, Any],
    period_start: date,
    period_end: date,
    parameter_rows: list[dict[str, Any]],
    concepts: dict[str, dict[str, Any]],
    records: dict[date, dict[str, Any]],
) -> AmountEstimate:
    """Evaluate only a published, reviewed amount rule using explicit closed data.

    Flow concepts need a complete monthly close for every month in the fiscal
    range. Balance-sheet concepts use the last month close. Complementary data
    is deliberately left for review because the catalog does not say whether it
    represents a monthly flow, a snapshot, or a count.
    """
    if not allowed:
        return AmountEstimate("NO_APLICA")
    formula = str(rule.get("formula_monto") or "").strip()
    if not formula:
        return AmountEstimate("SIN_DATOS_PARA_ESTIMAR")
    if (
        rule.get("formula_monto_validada") is not True
        or rule.get("estado_publicacion", "PUBLICADA") != "PUBLICADA"
        or rule.get("rule_active", rule.get("activo", True)) is not True
        or rule.get("norma_estado", "VIGENTE") != "VIGENTE"
        or not rule.get("norma_nombre")
        or not str(rule.get("norma_fuente") or "").startswith("https://")
    ):
        return AmountEstimate("PENDIENTE_REVISION")

    normalized = _PARAMETER_REFERENCE.sub(lambda match: f"PARAM_{match.group(1)}", formula)
    try:
        references = compile_financial_formula(normalized)
    except FormulaSyntaxError:
        return AmountEstimate("PENDIENTE_REVISION")

    values: dict[str, Decimal] = {}
    parameter_trace: list[dict[str, str | None]] = []
    concept_trace: list[dict[str, Any]] = []
    financial_bases: list[tuple[str, Decimal]] = []
    for reference in sorted(references):
        if reference.startswith("PARAM_"):
            code = reference.removeprefix("PARAM_")
            parameter = effective_parameter_row(parameter_rows, code, period_start)
            if parameter is None:
                return AmountEstimate("SIN_DATOS_PARA_ESTIMAR")
            value = _parameter_decimal(parameter)
            if value is None:
                return AmountEstimate("PENDIENTE_REVISION")
            values[reference] = value
            parameter_trace.append(
                {
                    "nombre": str(parameter.get("nombre") or "Parámetro normativo"),
                    "valor": str(value),
                    "unidad": parameter.get("unidad"),
                    "fuente": parameter.get("fuente"),
                }
            )
            continue

        concept = concepts.get(reference)
        if concept is None or concept.get("tipo_dato") not in {"NUMERICO", "ENTERO"}:
            return AmountEstimate("PENDIENTE_REVISION")
        block = str(concept.get("bloque") or "")
        if block in _STOCK_BLOCKS:
            required_periods = [period_end.replace(day=1)]
        elif block in _FLOW_BLOCKS:
            required_periods = _months(period_start, period_end)
        else:
            return AmountEstimate("PENDIENTE_REVISION")

        source_values: list[tuple[date, Decimal, dict[str, Any]]] = []
        for source_period in required_periods:
            record = records.get(source_period)
            if record is None:
                return AmountEstimate("SIN_DATOS_PARA_ESTIMAR")
            if reference in record.get("unverified", set()):
                return AmountEstimate("PENDIENTE_REVISION")
            if reference not in record.get("values", {}):
                return AmountEstimate("SIN_DATOS_PARA_ESTIMAR")
            raw_value = record["values"][reference]
            if not isinstance(raw_value, Decimal) or not raw_value.is_finite():
                return AmountEstimate("PENDIENTE_REVISION")
            source_values.append((source_period, raw_value, record))
        value = (
            source_values[-1][1]
            if block in _STOCK_BLOCKS
            else sum((source[1] for source in source_values), Decimal("0"))
        )
        values[reference] = value
        if concept.get("unidad") == "USD":
            financial_bases.append((reference, value))
        concept_trace.append(
            {
                "nombre": str(concept.get("nombre") or reference.replace("_", " ").title()),
                "valor": str(value),
                "unidad": concept.get("unidad"),
                "periodo_desde": source_values[0][0].isoformat(),
                "periodo_hasta": source_values[-1][0].isoformat(),
                "versiones": sorted({int(source[2]["version"]) for source in source_values}),
            }
        )

    try:
        raw_amount, calculation_status = evaluate_formula_with_status(normalized, values)
    except FormulaSyntaxError:
        return AmountEstimate("PENDIENTE_REVISION")
    if raw_amount is None:
        return AmountEstimate(
            "SIN_DATOS_PARA_ESTIMAR" if calculation_status == "SIN_DATO" else "PENDIENTE_REVISION"
        )
    if raw_amount < 0:
        return AmountEstimate("PENDIENTE_REVISION")
    try:
        amount = raw_amount.quantize(_CENT, rounding=ROUND_HALF_UP)
    except DecimalException:
        return AmountEstimate("PENDIENTE_REVISION")
    if amount == 0 and raw_amount != 0:
        return AmountEstimate("PENDIENTE_REVISION")

    base = financial_bases[0][1] if len(financial_bases) == 1 else None
    trace: dict[str, Any] = {
        "periodo_desde": period_start.isoformat(),
        "periodo_hasta": period_end.isoformat(),
        "regla": {
            "nombre": str(rule.get("rule_name") or "Regla aprobada"),
            "revision": str(rule.get("regla_obligacion_id") or ""),
            "vigente_desde": _iso(rule.get("vigente_desde")),
            "vigente_hasta": _iso(rule.get("vigente_hasta")),
        },
        "fuente_normativa": {
            "nombre": str(rule["norma_nombre"]),
            "url": str(rule["norma_fuente"]),
        },
        "datos_financieros": concept_trace,
        "parametros": parameter_trace,
        "resultado_sin_redondear": str(raw_amount),
        "redondeo": "USD a centavos con redondeo comercial",
    }
    return AmountEstimate("CERO_COMPROBADO" if amount == 0 else "ESTIMADO", base, amount, trace)


def _iso(value: Any) -> str | None:
    return value.isoformat() if isinstance(value, date) else None
