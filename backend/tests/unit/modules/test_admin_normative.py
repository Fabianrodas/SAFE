"""Pure validation for administrator-managed normative formulas."""

import pytest

from app.modules.admin.normative import validate_normative_formula


@pytest.mark.parametrize(
    "formula",
    [
        "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
        "${SALARIO_BASICO} * 0.1",
        "(${BASE_IMPONIBLE} - ${DEDUCCION}) * ${TASA_IVA}",
        "INGRESOS_OPERACIONALES * ${TASA_IVA}",
    ],
)
def test_accepts_supported_formula_syntax_without_evaluating_it(formula: str) -> None:
    assert validate_normative_formula(formula) is None


@pytest.mark.parametrize(
    "formula",
    [
        "__import__('os').system('whoami')",
        "${not-a-code} + 1",
        "FECHA_SEGUN_NOVENO_DIGITO(periodo, )",
        "${TASA_IVA} ** 999999999",
        "9" * 400,
    ],
)
def test_rejects_unknown_or_malformed_formula_syntax(formula: str) -> None:
    with pytest.raises(ValueError, match="NORMATIVE_FORMULA_INVALID"):
        validate_normative_formula(formula)
