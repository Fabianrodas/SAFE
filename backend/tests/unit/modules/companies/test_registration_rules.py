"""Reglas tributarias y de clasificación empresarial del registro."""

from datetime import UTC, date, datetime
from decimal import Decimal

import pytest

from app.modules.companies import registration
from app.modules.companies.registration import _taxpayer_code
from app.modules.companies.schemas import CompanyPatchRequest, CompanyRecordResponse


def test_rimpe_emprendedor_has_a_separate_taxpayer_type_for_societies() -> None:
    assert _taxpayer_code("RIMPE_EMPRENDEDOR", "JURIDICA") == "RIMPE_EMPRENDEDOR_SOCIEDAD"


def test_registration_business_day_uses_guayaquil_after_utc_midnight() -> None:
    today = getattr(registration, "_today_in_ecuador", None)
    assert callable(today)

    just_after_utc_midnight = datetime(2026, 12, 5, 1, 0, tzinfo=UTC)
    assert today(just_after_utc_midnight) == date(2026, 12, 4)


def test_reported_annual_sales_take_precedence_over_employee_estimate() -> None:
    classify = getattr(registration, "_classify_company_size", None)
    assert callable(classify)

    classification = classify(2, Decimal("120000"), 2025)

    assert classification.tamano_empresa == "PEQUENA"
    assert classification.criterio == "VENTAS_ANUALES_DECLARADAS"
    assert classification.periodo == 2025


def test_company_response_exposes_sales_amount_period_and_classification_source() -> None:
    assert {
        "regimen_tributario",
        "ventas_anuales",
        "periodo_ventas_anuales",
        "fuente_clasificacion_tamano",
    }.issubset(CompanyRecordResponse.model_fields)


def test_invalid_business_email_uses_a_spanish_field_message() -> None:
    with pytest.raises(ValueError, match="Ingresa un correo electrónico válido"):
        CompanyPatchRequest(correo_empresarial="correo-incompleto")


@pytest.mark.parametrize(
    ("sales", "expected"),
    [
        (Decimal("100000"), "MICRO"),
        (Decimal("100000.01"), "PEQUENA"),
        (Decimal("1000000"), "PEQUENA"),
        (Decimal("1000000.01"), "MEDIANA"),
        (Decimal("5000000"), "MEDIANA"),
        (Decimal("5000000.01"), "GRANDE"),
    ],
)
def test_sales_classification_uses_inec_sales_ranges(sales: Decimal, expected: str) -> None:
    classification = registration._classify_company_size(2, sales, 2025)

    assert classification.tamano_empresa == expected
    assert classification.criterio == "VENTAS_ANUALES_DECLARADAS"
    assert classification.periodo == 2025


def test_zero_or_missing_sales_falls_back_to_employee_count() -> None:
    assert registration._classify_company_size(50, Decimal("0"), 2025).tamano_empresa == "MEDIANA"
    assert registration._classify_company_size(50, None, None).criterio == "PERSONAL_REGISTRADO"
