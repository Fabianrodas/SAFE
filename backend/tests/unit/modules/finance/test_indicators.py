"""Safe formula evaluation for persisted financial indicators."""

from decimal import Decimal

import pytest

from app.modules.finance.indicators import FormulaSyntaxError, evaluate_formula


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


def test_formula_input_and_token_limits_are_enforced():
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula("1" * 513, {})
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula(" + ".join(["1"] * 130), {})


def test_parenthesis_depth_limit_is_enforced():
    with pytest.raises(FormulaSyntaxError):
        evaluate_formula("(" * 33 + "1" + ")" * 33, {})
