"""The admin cannot publish an incomplete or ambiguous local holiday calendar."""

from collections.abc import Callable
from datetime import date

import pytest

from app.core.errors import UnprocessableError
from app.modules.admin.normative import _formula_error, _parameter_values
from app.modules.admin.normative_schemas import AdminNormativeParameterWrite


@pytest.fixture
def valid_payload() -> AdminNormativeParameterWrite:
    return AdminNormativeParameterWrite(
        codigo="CALENDARIO_FERIADOS_EC",
        nombre="Calendario de feriados Ecuador 2026",
        categoria="TRIBUTARIO",
        tipo_valor="TABLA",
        valor={
            "version": "2026.1",
            "desde": "2026-01-01",
            "hasta": "2026-12-31",
            "feriados_nacionales": [],
            "feriados_locales": {"GUAYAS|GUAYAQUIL": []},
            "localidades_cubiertas": ["GUAYAS|GUAYAQUIL"],
        },
        fuente="https://www.sri.gob.ec/calendario-responsabilidades-tributarias",
        vigente_desde=date(2026, 1, 1),
        vigente_hasta=date(2026, 12, 31),
    )


def test_holiday_calendar_parameter_accepts_explicit_version_and_geographic_coverage(
    valid_payload: AdminNormativeParameterWrite,
) -> None:
    normalized = _parameter_values(valid_payload)

    assert normalized["codigo"] == "CALENDARIO_FERIADOS_EC"
    assert normalized["valor"]["version"] == "2026.1"


@pytest.mark.parametrize(
    "formula",
    [
        "FECHA_MENSUAL_SIGUIENTE_NOVENO_DIGITO",
        "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
        "FECHA_SEMESTRAL_IVA_RIMPE",
        "FECHA_RETENCIONES_RIMPE_SEMESTRAL",
        "FECHA_ANUAL_RENTA_SOCIEDAD",
        "FECHA_ANUAL_RENTA_RIMPE_NATURAL",
        "FECHA_ANUAL_RENTA_RIMPE_SOCIEDAD",
        "FECHA_ANUAL_RENTA_RIMPE_NEGOCIO_POPULAR",
    ],
)
def test_admin_accepts_only_named_reviewable_deadline_formulas(formula: str) -> None:
    _formula_error(formula, date_formula=True)


def test_admin_rejects_unknown_deadline_formula_even_when_it_looks_like_a_function() -> None:
    with pytest.raises(UnprocessableError) as error:
        _formula_error("FECHA_CUALQUIERA(periodo)", date_formula=True)

    assert error.value.code == "ADMIN_NORMATIVE_FORMULA_INVALID"


@pytest.mark.parametrize(
    "mutate",
    [
        lambda value: value.model_copy(update={"tipo_valor": "TEXTO"}),
        lambda value: value.valor.update(hasta="2027-01-01"),
        lambda value: value.valor.update(feriados_nacionales=["2026-02-30"]),
        lambda value: value.valor.update(localidades_cubiertas=[]),
        lambda value: value.valor.update(feriados_locales={"Guayas|Guayaquil": []}),
        lambda value: value.valor.update(feriados_locales={"GUAYAS|GUAYAQUIL": ["2025-12-31"]}),
        lambda value: value.valor.update(version=" "),
        lambda value: value.model_copy(update={"fuente": "texto sin fuente"}),
    ],
)
def test_holiday_calendar_parameter_rejects_missing_or_unverifiable_data(
    valid_payload: AdminNormativeParameterWrite,
    mutate: Callable[[AdminNormativeParameterWrite], AdminNormativeParameterWrite | None],
) -> None:
    payload = valid_payload.model_copy(deep=True)
    payload = mutate(payload) or payload

    with pytest.raises(UnprocessableError) as error:
        _parameter_values(payload)

    assert error.value.code == "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID"
