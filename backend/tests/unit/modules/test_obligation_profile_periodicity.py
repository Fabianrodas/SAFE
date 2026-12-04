"""Catalog cycles are resolved against the taxpayer's saved filing profile."""

import pytest

from app.modules.obligations.instances import (
    _calendar_deadline_scope_supported,
    _periodicity_for_company,
)


@pytest.mark.parametrize(
    (
        "code",
        "catalog_periodicity",
        "taxpayer",
        "iva_periodicity",
        "withholding_agent",
        "expected",
    ),
    [
        ("IVA_MENSUAL", "MENSUAL", "SOCIEDAD_GENERAL", "MENSUAL", False, "MENSUAL"),
        (
            "IVA_MENSUAL",
            "MENSUAL",
            "RIMPE_EMPRENDEDOR",
            "SEMESTRAL",
            False,
            "SEMESTRAL",
        ),
        (
            "IVA_MENSUAL",
            "MENSUAL",
            "RIMPE_EMPRENDEDOR_SOCIEDAD",
            "SEMESTRAL",
            False,
            "SEMESTRAL",
        ),
        (
            "IVA_MENSUAL",
            "MENSUAL",
            "RIMPE_NEGOCIO_POPULAR",
            "NO_APLICA",
            False,
            "NO_APLICA",
        ),
        (
            "RET_FUENTE_MENSUAL",
            "MENSUAL",
            "RIMPE_EMPRENDEDOR",
            "SEMESTRAL",
            True,
            "SEMESTRAL",
        ),
        (
            "RET_FUENTE_MENSUAL",
            "MENSUAL",
            "RIMPE_EMPRENDEDOR",
            "SEMESTRAL",
            False,
            "NO_APLICA",
        ),
        (
            "RET_FUENTE_MENSUAL",
            "MENSUAL",
            "SOCIEDAD_GENERAL",
            "MENSUAL",
            False,
            "MENSUAL",
        ),
        ("IR_SOCIEDADES", "ANUAL", "SOCIEDAD_GENERAL", "MENSUAL", False, "ANUAL"),
    ],
)
def test_periodicity_comes_from_taxpayer_profile_and_rule_catalog(
    code: str,
    catalog_periodicity: str,
    taxpayer: str,
    iva_periodicity: str,
    withholding_agent: bool,
    expected: str,
) -> None:
    result = _periodicity_for_company(
        {"codigo": code, "periodicidad": catalog_periodicity},
        {
            "tipo_contribuyente_codigo": taxpayer,
            "periodicidad_iva": iva_periodicity,
            "agente_retencion": withholding_agent,
        },
    )

    assert result == expected


@pytest.mark.parametrize(
    "company",
    [
        {"contribuyente_especial": True, "gran_contribuyente": False},
        {"contribuyente_especial": False, "gran_contribuyente": True},
    ],
)
def test_calendar_is_not_generated_when_special_taxpayer_dates_are_not_modelled(
    company: dict[str, bool],
) -> None:
    assert _calendar_deadline_scope_supported(company) is False


def test_regular_microbusiness_profile_can_use_the_ninth_digit_calendar() -> None:
    assert (
        _calendar_deadline_scope_supported(
            {"contribuyente_especial": False, "gran_contribuyente": False}
        )
        is True
    )
