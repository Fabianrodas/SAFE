from datetime import date
from decimal import Decimal

import pytest

from app.modules.obligations.amounts import calculate_obligation_amount
from app.modules.obligations.schemas import ObligationAmountTrace

PERIOD_START = date(2026, 1, 1)
PERIOD_END = date(2026, 2, 28)
RULE = {
    "formula_monto": "INGRESOS_OPERACIONALES * ${TASA_PRUEBA}",
    "formula_monto_validada": True,
    "estado_publicacion": "PUBLICADA",
    "rule_active": True,
    "regla_obligacion_id": "obligation-rule-revision-4",
    "rule_name": "Estimación de prueba",
    "vigente_desde": date(2026, 1, 1),
    "vigente_hasta": None,
    "norma_estado": "VIGENTE",
    "norma_nombre": "Norma de prueba",
    "norma_fuente": "https://example.test/norma",
}
CONCEPTS = {
    "INGRESOS_OPERACIONALES": {
        "nombre": "Ingresos operacionales",
        "bloque": "INGRESO",
        "tipo_dato": "NUMERICO",
        "unidad": "USD",
    }
}
RECORDS = {
    date(2026, 1, 1): {
        "version": 1,
        "values": {"INGRESOS_OPERACIONALES": Decimal("1000.00")},
    },
    date(2026, 2, 1): {
        "version": 2,
        "values": {"INGRESOS_OPERACIONALES": Decimal("500.00")},
    },
}
PARAMETERS = [
    {
        "codigo": "TASA_PRUEBA",
        "nombre": "Tasa de prueba",
        "tipo_valor": "PORCENTAJE",
        "valor": 0.12,
        "unidad": "fracción",
        "fuente": "https://example.test/tasa",
        "activo": True,
        "vigente_desde": date(2026, 1, 1),
        "vigente_hasta": None,
    }
]


def test_amount_estimate_uses_closed_flow_period_and_keeps_full_trace() -> None:
    estimate = calculate_obligation_amount(
        allowed=True,
        rule=RULE,
        period_start=PERIOD_START,
        period_end=PERIOD_END,
        parameter_rows=PARAMETERS,
        concepts=CONCEPTS,
        records=RECORDS,
    )

    assert estimate.status == "ESTIMADO"
    assert estimate.base == Decimal("1500.00")
    assert estimate.amount == Decimal("180.00")
    assert estimate.trace is not None
    assert estimate.trace["periodo_desde"] == "2026-01-01"
    assert estimate.trace["regla"]["revision"] == "obligation-rule-revision-4"
    assert estimate.trace["fuente_normativa"]["url"] == "https://example.test/norma"
    assert estimate.trace["datos_financieros"][0]["versiones"] == [1, 2]
    typed_trace = ObligationAmountTrace.model_validate(estimate.trace)
    assert typed_trace.regla.revision == "obligation-rule-revision-4"


def test_amount_estimate_does_not_treat_missing_month_as_zero() -> None:
    estimate = calculate_obligation_amount(
        allowed=True,
        rule=RULE,
        period_start=PERIOD_START,
        period_end=PERIOD_END,
        parameter_rows=PARAMETERS,
        concepts=CONCEPTS,
        records={date(2026, 1, 1): RECORDS[date(2026, 1, 1)]},
    )

    assert estimate.status == "SIN_DATOS_PARA_ESTIMAR"
    assert estimate.amount is None


@pytest.mark.parametrize(
    ("raw_value", "expected_status"),
    [(Decimal("0"), "CERO_COMPROBADO"), (Decimal("0.004"), "PENDIENTE_REVISION")],
)
def test_verified_zero_is_distinct_from_a_positive_amount_below_one_cent(
    raw_value: Decimal, expected_status: str
) -> None:
    records = {
        date(2026, 1, 1): {
            "version": 1,
            "values": {"INGRESOS_OPERACIONALES": raw_value},
        },
        date(2026, 2, 1): {
            "version": 2,
            "values": {"INGRESOS_OPERACIONALES": Decimal("0")},
        },
    }
    estimate = calculate_obligation_amount(
        allowed=True,
        rule=RULE,
        period_start=PERIOD_START,
        period_end=PERIOD_END,
        parameter_rows=PARAMETERS,
        concepts=CONCEPTS,
        records=records,
    )

    assert estimate.status == expected_status
    assert estimate.amount == (Decimal("0.00") if expected_status == "CERO_COMPROBADO" else None)


def test_unreviewed_or_unsourced_amount_rule_never_creates_an_estimate() -> None:
    for rule in (
        {**RULE, "formula_monto_validada": False},
        {**RULE, "norma_fuente": None},
    ):
        estimate = calculate_obligation_amount(
            allowed=True,
            rule=rule,
            period_start=PERIOD_START,
            period_end=PERIOD_END,
            parameter_rows=PARAMETERS,
            concepts=CONCEPTS,
            records=RECORDS,
        )

        assert estimate.status == "PENDIENTE_REVISION"
        assert estimate.amount is None


def test_disallowed_obligation_is_not_mislabeled_as_missing_data() -> None:
    estimate = calculate_obligation_amount(
        allowed=False,
        rule=RULE,
        period_start=PERIOD_START,
        period_end=PERIOD_END,
        parameter_rows=PARAMETERS,
        concepts=CONCEPTS,
        records=RECORDS,
    )

    assert estimate.status == "NO_APLICA"
