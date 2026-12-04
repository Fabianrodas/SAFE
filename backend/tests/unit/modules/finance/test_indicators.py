"""Safe formula evaluation for persisted financial indicators."""

from decimal import Decimal
from uuid import UUID

import pytest

from app.modules.finance.indicators import (
    FormulaSyntaxError,
    _resolve_variables,
    _select_applicable_magnitudes,
    evaluate_formula,
    evaluate_formula_with_status,
    evaluate_indicator_formula,
)


@pytest.mark.parametrize(
    ("expression", "expected"),
    [
        ("1 + 2 * 3", Decimal("7")),
        ("(ACTIVO_CORRIENTE - INVENTARIOS) / PASIVO_CORRIENTE", Decimal("2")),
        ("10 - 3 - 2", Decimal("5")),
        ("-(-2.5) + +.5", Decimal("3.0")),
        ("2 / 4", Decimal("0.5")),
    ],
)
def test_evaluates_supported_financial_formula(expression, expected):
    actual = evaluate_formula(
        expression,
        {
            "ACTIVO_CORRIENTE": Decimal("20"),
            "INVENTARIOS": Decimal("4"),
            "PASIVO_CORRIENTE": Decimal("8"),
        },
    )

    assert actual == expected


@pytest.mark.parametrize(
    "expression",
    [
        "ACTIVO_TOTAL.__class__",
        "__import__(1)",
        "A ** 2",
        "A // 2",
        "A +",
        "A B",
        "A; DROP TABLE indicador",
        "a + 1",
        "1e3",
    ],
)
def test_rejects_syntax_outside_the_financial_grammar(expression):
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula(expression, {"A": Decimal("2")})


def test_missing_variable_and_division_by_zero_are_unavailable_not_zero():
    assert evaluate_formula("A + MISSING", {"A": Decimal("5")}) is None
    assert evaluate_formula("A / B", {"A": Decimal("5"), "B": Decimal("0")}) is None


def test_calculation_status_distinguishes_missing_denominator_and_measured_zero():
    assert evaluate_formula_with_status("A + MISSING", {"A": Decimal("5")}) == (
        None,
        "SIN_DATO",
    )
    assert evaluate_formula_with_status("A / B", {"A": Decimal("5"), "B": Decimal("0")}) == (
        None,
        "NO_INTERPRETABLE",
    )
    assert evaluate_formula_with_status("A", {"A": Decimal("0")}) == (
        Decimal("0.000000"),
        "CALCULADO",
    )


def test_known_zero_denominator_takes_precedence_over_missing_numerator():
    assert evaluate_formula_with_status("MISSING / B", {"B": Decimal("0")}) == (
        None,
        "NO_INTERPRETABLE",
    )


@pytest.mark.parametrize("equity", [Decimal("0"), Decimal("-50")])
def test_equity_ratios_are_not_interpretable_with_nonpositive_equity(equity):
    assert evaluate_indicator_formula(
        "UTILIDAD_NETA / PATRIMONIO",
        {"UTILIDAD_NETA": Decimal("20"), "PATRIMONIO": equity},
    ) == (None, "NO_INTERPRETABLE")


def test_formula_input_and_token_limits_are_enforced():
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula("1" * 513, {})
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula(" + ".join(["1"] * 130), {})


def test_parenthesis_depth_limit_is_enforced():
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula("(" * 33 + "1" + ")" * 33, {})


def test_cluster_magnitude_overrides_global_and_snapshot_matches_used_formula():
    cluster_id = UUID("00000000-0000-0000-0000-000000000001")
    magnitudes = [
        {"codigo": "ACTIVO_CORRIENTE", "expresion": "EFECTIVO", "version": 1, "cluster_id": None},
        {
            "codigo": "ACTIVO_CORRIENTE",
            "expresion": "EFECTIVO + OTROS_ACTIVOS_CORRIENTES",
            "version": 2,
            "cluster_id": cluster_id,
        },
        {
            "codigo": "ACTIVO_CORRIENTE",
            "expresion": "EFECTIVO",
            "version": 10,
            "cluster_id": UUID(int=2),
        },
    ]

    selected = _select_applicable_magnitudes(magnitudes, cluster_id)
    values, snapshot = _resolve_variables(
        {"EFECTIVO": Decimal("10"), "OTROS_ACTIVOS_CORRIENTES": Decimal("3")},
        selected,
    )

    assert values["ACTIVO_CORRIENTE"] == Decimal("13.000000")
    assert snapshot == [
        {
            "codigo": "ACTIVO_CORRIENTE",
            "version": "2",
            "expresion": "EFECTIVO + OTROS_ACTIVOS_CORRIENTES",
        }
    ]


def test_cluster_magnitude_override_supports_dotted_text_versions():
    cluster_id = UUID("00000000-0000-0000-0000-000000000001")
    selected = _select_applicable_magnitudes(
        [
            {
                "codigo": "ACTIVO_CORRIENTE",
                "expresion": "EFECTIVO",
                "version": "1.0",
                "cluster_id": None,
            },
            {
                "codigo": "ACTIVO_CORRIENTE",
                "expresion": "EFECTIVO + OTROS_ACTIVOS_CORRIENTES",
                "version": "2.0",
                "cluster_id": cluster_id,
            },
        ],
        cluster_id,
    )

    assert selected[0]["version"] == "2.0"
