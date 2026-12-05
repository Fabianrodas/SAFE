from datetime import date

import pytest

from app.modules.obligations.rules import (
    Applicability,
    effective_parameter,
    evaluate_rule,
    ninth_digit,
)


@pytest.mark.parametrize(
    ("ruc", "expected"),
    [("1792146700001", 0), ("1792146710001", 1), ("1792146790001", 9)],
)
def test_ninth_digit_reads_ninth_character_and_validates_ruc_shape(ruc: str, expected: int) -> None:
    assert ninth_digit(ruc) == expected


@pytest.mark.parametrize("ruc", ["1792146739002", "17921467A9001", "short"])
def test_ninth_digit_rejects_invalid_ruc_shape(ruc: str) -> None:
    with pytest.raises(ValueError):
        ninth_digit(ruc)


def test_rule_vigency_is_inclusive_at_both_boundaries() -> None:
    rule = {"activo": True, "vigente_desde": date(2026, 1, 1), "vigente_hasta": date(2026, 12, 31)}
    company = {"ruc": "1792146739001"}

    assert evaluate_rule(rule, company, date(2026, 1, 1)).state is Applicability.APPLIES
    assert evaluate_rule(rule, company, date(2026, 12, 31)).state is Applicability.APPLIES
    assert evaluate_rule(rule, company, date(2025, 12, 31)).state is Applicability.DOES_NOT_APPLY
    assert evaluate_rule(rule, company, date(2027, 1, 1)).state is Applicability.DOES_NOT_APPLY


def test_rule_digit_range_includes_0_and_9_boundaries() -> None:
    rule = {
        "activo": True,
        "noveno_digito_desde": 0,
        "noveno_digito_hasta": 9,
    }

    assert (
        evaluate_rule(rule, {"ruc": "1792146700001"}, date(2026, 6, 1)).state
        is Applicability.APPLIES
    )
    assert (
        evaluate_rule(rule, {"ruc": "1792146790001"}, date(2026, 6, 1)).state
        is Applicability.APPLIES
    )


def test_rule_digit_range_rejects_a_digit_outside_its_inclusive_bounds() -> None:
    rule = {"activo": True, "noveno_digito_desde": 4, "noveno_digito_hasta": 8}

    result = evaluate_rule(rule, {"ruc": "1792146730001"}, date(2026, 6, 1))

    assert result.state is Applicability.DOES_NOT_APPLY
    assert result.reason == "NINTH_DIGIT_MISMATCH"


def test_unknown_required_company_value_is_undetermined() -> None:
    rule = {"activo": True, "requiere_contabilidad": True}

    result = evaluate_rule(rule, {"lleva_contabilidad": None}, date(2026, 6, 1))

    assert result.state is Applicability.UNDETERMINED
    assert result.reason == "MISSING_COMPANY_DATA"


@pytest.mark.parametrize(
    ("expected", "actual", "state"),
    [
        (True, True, Applicability.APPLIES),
        (True, False, Applicability.DOES_NOT_APPLY),
        (False, False, Applicability.APPLIES),
        (False, True, Applicability.DOES_NOT_APPLY),
        (True, None, Applicability.UNDETERMINED),
        (None, False, Applicability.APPLIES),
    ],
)
def test_rule_can_filter_by_withholding_agent_without_collapsing_unknown(
    expected: bool | None, actual: bool | None, state: Applicability
) -> None:
    result = evaluate_rule(
        {"activo": True, "requiere_agente_retencion": expected},
        {"agente_retencion": actual},
        date(2026, 6, 1),
    )

    assert result.state is state


def test_missing_normative_parameter_makes_rule_undetermined() -> None:
    rule = {
        "activo": True,
        "formula_fecha": "FECHA_VENCIMIENTO(${DIA_VENCIMIENTO_RUC})",
        "formula_fecha_validada": True,
    }

    result = evaluate_rule(
        rule,
        {"ruc": "1792146739001"},
        date(2026, 6, 1),
        parameters={},
    )

    assert result.state is Applicability.UNDETERMINED
    assert result.reason == "MISSING_NORMATIVE_PARAMETER"
    assert result.missing_parameters == ("DIA_VENCIMIENTO_RUC",)


def test_unreviewed_amount_formula_does_not_block_a_validated_deadline() -> None:
    rule = {
        "activo": True,
        "formula_fecha": "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
        "formula_fecha_validada": True,
        "formula_monto": "${INGRESOS_OPERACIONALES} * ${TASA_PRUEBA}",
        "formula_monto_validada": False,
    }

    result = evaluate_rule(rule, {"ruc": "1792146739001"}, date(2026, 6, 1), parameters={})

    assert result.state is Applicability.APPLIES


def test_effective_parameter_uses_inclusive_validity_and_newest_version() -> None:
    rows = [
        {
            "codigo": "RATE",
            "valor": 12,
            "activo": True,
            "vigente_desde": date(2024, 1, 1),
            "vigente_hasta": None,
        },
        {
            "codigo": "RATE",
            "valor": 15,
            "activo": True,
            "vigente_desde": date(2026, 4, 1),
            "vigente_hasta": date(2026, 12, 31),
        },
        {
            "codigo": "RATE",
            "valor": 18,
            "activo": True,
            "vigente_desde": date(2027, 1, 1),
            "vigente_hasta": None,
        },
    ]

    assert effective_parameter(rows, "RATE", date(2026, 4, 1)) == 15
    assert effective_parameter(rows, "RATE", date(2027, 1, 1)) == 18
    assert effective_parameter(rows, "ABSENT", date(2026, 6, 1)) is None


def test_effective_parameter_skips_expired_and_inactive_values() -> None:
    rows = [
        {
            "codigo": "RATE",
            "valor": 12,
            "activo": True,
            "vigente_desde": date(2024, 1, 1),
            "vigente_hasta": date(2025, 12, 31),
        },
        {
            "codigo": "RATE",
            "valor": 99,
            "activo": False,
            "vigente_desde": date(2026, 1, 1),
            "vigente_hasta": None,
        },
    ]

    assert effective_parameter(rows, "RATE", date(2026, 6, 1)) is None
