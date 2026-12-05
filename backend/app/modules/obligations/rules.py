"""Safe evaluation helpers for dated obligation rules.

Only explicit structured conditions and ``${PARAMETER_CODE}`` references are
interpreted here. Formula strings are never passed to Python or SQL eval.
"""

import re
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from typing import Any

from app.modules.companies.catalogs import validate_ruc_format

_PARAMETER_REFERENCE = re.compile(r"\$\{([A-Z][A-Z0-9_]*)\}")


class Applicability(StrEnum):
    APPLIES = "APLICA"
    DOES_NOT_APPLY = "NO_APLICA"
    UNDETERMINED = "INDETERMINADA"


@dataclass(frozen=True)
class RuleEvaluation:
    state: Applicability
    reason: str | None = None
    missing_parameters: tuple[str, ...] = ()


def ninth_digit(ruc: str) -> int:
    """Read the RUC's ninth digit after structural format validation."""
    validation = validate_ruc_format(ruc)
    if not validation.is_valid:
        raise ValueError("RUC_FORMAT_INVALID")
    return int(validation.normalized_ruc[8])


def _as_date(value: Any) -> date | None:
    if value is None or isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except ValueError:
            return None
    return None


def effective_parameter(rows: list[dict[str, Any]], code: str, on_date: date) -> Any | None:
    """Return a single unambiguous active parameter version effective on a date."""

    row = effective_parameter_row(rows, code, on_date)
    return row.get("valor") if row is not None else None


def effective_parameter_row(
    rows: list[dict[str, Any]], code: str, on_date: date
) -> dict[str, Any] | None:
    """Return the full, uniquely effective normative-parameter version."""

    def applies_on_date(row: dict[str, Any]) -> bool:
        starts = _as_date(row.get("vigente_desde"))
        ends = _as_date(row.get("vigente_hasta"))
        return (starts is None or starts <= on_date) and (ends is None or ends >= on_date)

    effective = [
        row
        for row in rows
        if row.get("codigo") == code and row.get("activo") is True and applies_on_date(row)
    ]
    if not effective:
        return None
    effective.sort(
        key=lambda row: _as_date(row.get("vigente_desde")) or date.min,
        reverse=True,
    )
    latest_start = _as_date(effective[0].get("vigente_desde")) or date.min
    latest = [
        row for row in effective if (_as_date(row.get("vigente_desde")) or date.min) == latest_start
    ]
    if len(latest) != 1:
        return None
    return latest[0]


def referenced_parameter_codes(
    rule: dict[str, Any],
    formula_fields: tuple[str, ...] = ("formula_fecha", "formula_monto"),
) -> tuple[str, ...]:
    formula_text = " ".join(str(rule.get(field) or "") for field in formula_fields)
    return tuple(sorted(set(_PARAMETER_REFERENCE.findall(formula_text))))


def evaluate_rule(
    rule: dict[str, Any],
    company: dict[str, Any],
    on_date: date,
    *,
    parameters: dict[str, Any] | None = None,
) -> RuleEvaluation:
    """Evaluate profile, ninth-digit and validity predicates conservatively."""
    if rule.get("activo") is False:
        return RuleEvaluation(Applicability.DOES_NOT_APPLY, "RULE_INACTIVE")

    starts = _as_date(rule.get("vigente_desde"))
    ends = _as_date(rule.get("vigente_hasta"))
    if (starts is not None and on_date < starts) or (ends is not None and on_date > ends):
        return RuleEvaluation(Applicability.DOES_NOT_APPLY, "OUTSIDE_VALIDITY")

    predicates = (
        ("tipo_contribuyente_id", "tipo_contribuyente_id"),
        ("estructura_societaria_id", "estructura_societaria_id"),
        ("actividad_economica_id", "actividad_economica_id"),
        ("cluster_id", "cluster_id"),
        ("tamano_empresa", "tamano_empresa"),
        ("requiere_contabilidad", "lleva_contabilidad"),
        ("requiere_declaracion_impuestos", "declara_impuestos"),
        ("requiere_agente_retencion", "agente_retencion"),
    )
    missing_company_fields: list[str] = []
    for rule_key, company_key in predicates:
        expected = rule.get(rule_key)
        if expected is None:
            continue
        actual = company.get(company_key)
        if actual is None:
            missing_company_fields.append(company_key)
        elif actual != expected:
            return RuleEvaluation(Applicability.DOES_NOT_APPLY, "PROFILE_MISMATCH")

    digit_start = rule.get("noveno_digito_desde")
    digit_end = rule.get("noveno_digito_hasta")
    if digit_start is not None or digit_end is not None:
        try:
            digit = ninth_digit(str(company.get("ruc") or ""))
        except ValueError:
            missing_company_fields.append("ruc")
        else:
            if digit_start is None or digit_end is None:
                return RuleEvaluation(Applicability.UNDETERMINED, "INVALID_DIGIT_RANGE")
            if digit < digit_start or digit > digit_end:
                return RuleEvaluation(Applicability.DOES_NOT_APPLY, "NINTH_DIGIT_MISMATCH")

    if missing_company_fields:
        return RuleEvaluation(Applicability.UNDETERMINED, "MISSING_COMPANY_DATA")

    available_parameters = parameters or {}
    # A missing base or parameter for a monetary estimate must never suppress a
    # deadline that can already be calculated from the reviewed date rule.
    missing_parameters = tuple(
        code
        for code in referenced_parameter_codes(rule, ("formula_fecha",))
        if code not in available_parameters
    )
    if missing_parameters:
        return RuleEvaluation(
            Applicability.UNDETERMINED,
            "MISSING_NORMATIVE_PARAMETER",
            missing_parameters,
        )

    if rule.get("formula_fecha") and rule.get("formula_fecha_validada") is not True:
        return RuleEvaluation(Applicability.UNDETERMINED, "DATE_FORMULA_UNVALIDATED")

    return RuleEvaluation(Applicability.APPLIES)
