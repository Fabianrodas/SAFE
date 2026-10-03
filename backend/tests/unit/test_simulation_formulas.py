from decimal import Decimal

import pytest

from app.modules.simulations import formulas
from app.modules.simulations.formulas import SimulationFormulaError, evaluate_formula


def test_arithmetic_formula_uses_precedence_and_decimal_values() -> None:
    assert evaluate_formula("AMOUNT * 2 + 1 / 4", {"AMOUNT": Decimal("10.25")}) == Decimal("20.75")


@pytest.mark.parametrize(
    "formula",
    ["__import__('os')", "AMOUNT ** 2", "AMOUNT.real", "True", "UNKNOWN + 1", "1 / 0"],
)
def test_formula_rejects_unsafe_or_unavailable_operations(formula: str) -> None:
    with pytest.raises(SimulationFormulaError):
        evaluate_formula(formula, {"AMOUNT": Decimal("2")})


def test_formula_rejects_excessive_length_and_depth() -> None:
    with pytest.raises(SimulationFormulaError):
        evaluate_formula("1+" * 260 + "1", {})
    with pytest.raises(SimulationFormulaError):
        evaluate_formula("-" * 34 + "1", {})


def test_formula_compiler_returns_references_without_evaluating_values() -> None:
    assert formulas.compile_formula("AMOUNT * (RATE + 1)") == frozenset({"AMOUNT", "RATE"})


@pytest.mark.parametrize(
    "formula",
    ["__import__('os')", "AMOUNT.real", "AMOUNT ** 2", "True", "1 / 0", "A +"],
)
def test_formula_compiler_rejects_non_arithmetic_or_invalid_expressions(formula: str) -> None:
    with pytest.raises(SimulationFormulaError):
        formulas.compile_formula(formula)
