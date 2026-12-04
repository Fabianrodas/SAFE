"""Validaciones conservadoras para RUC ecuatoriano y catálogos de onboarding."""

from app.modules.companies.catalogs import validate_ruc_format


def test_accepts_thirteen_digits_with_primary_establishment_suffix() -> None:
    result = validate_ruc_format(" 1792146739001 ")

    assert result.is_valid is True
    assert result.normalized_ruc == "1792146739001"
    assert result.code is None


def test_rejects_non_numeric_or_wrong_length_ruc() -> None:
    assert validate_ruc_format("17921467390A1").code == "RUC_FORMAT_INVALID"
    assert validate_ruc_format("179214673900").code == "RUC_LENGTH_INVALID"


def test_rejects_non_primary_establishment_suffix() -> None:
    result = validate_ruc_format("1792146739002")

    assert result.is_valid is False
    assert result.code == "RUC_ESTABLISHMENT_INVALID"


def test_rejects_ruc_with_zero_province_prefix() -> None:
    result = validate_ruc_format("0099999999001")

    assert result.is_valid is False
    assert result.code == "RUC_PROVINCE_INVALID"


def test_does_not_invent_a_check_digit_for_company_ruc() -> None:
    # SRI indica que no existe un algoritmo de validación para RUC de sociedades.
    result = validate_ruc_format("1790000000001")

    assert result.is_valid is True
