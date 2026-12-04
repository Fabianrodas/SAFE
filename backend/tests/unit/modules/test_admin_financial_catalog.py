"""Strict compile and validation rules for financial admin configuration."""

from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.errors import ConflictError, UnprocessableError
from app.modules.admin.financial_catalog import (
    _ensure_formula_dependencies_survive,
    _validate_concept_storage_type,
)
from app.modules.admin.financial_catalog_schemas import (
    AdminFinancialBenchmarkWrite,
    AdminFinancialConceptWrite,
    AdminFinancialIndicatorWrite,
)
from app.modules.finance.indicators import FormulaSyntaxError, compile_financial_formula


def _indicator(**changes: object) -> dict[str, object]:
    return {
        "codigo": "TEST_INDICATOR",
        "factor": "LIQUIDEZ",
        "nombre": "Indicador de prueba",
        "formula": "ACTIVO_CORRIENTE / PASIVO_CORRIENTE",
        "activo": True,
        **changes,
    }


def _benchmark(**changes: object) -> dict[str, object]:
    return {
        "indicador_id": "00000000-0000-0000-0000-000000000001",
        "cluster_id": "00000000-0000-0000-0000-000000000002",
        "banda_tamano": "PEQUENA",
        "periodo_referencia": "2026-01-01",
        "fuente": "https://example.org/benchmark-2026",
        "cantidad_muestra": 42,
        "percentil_10": "1",
        "percentil_25": "2",
        "percentil_50": "3",
        "percentil_75": "4",
        "percentil_90": "5",
        "activo": True,
        **changes,
    }


def _concept(**changes: object) -> dict[str, object]:
    return {
        "codigo": "TEST_CONCEPT",
        "nombre": "Concepto financiero de prueba",
        "bloque": "ACTIVO",
        "tipo_dato": "NUMERICO",
        "regla_validacion": {},
        **changes,
    }


def test_financial_formula_compiler_returns_only_safe_variable_references():
    assert compile_financial_formula("ACTIVO * (PASIVO + 2)") == frozenset({"ACTIVO", "PASIVO"})


@pytest.mark.parametrize(
    "formula",
    ["__import__(1)", "ACTIVO.__class__", "A ** 2", "A +", "A; DROP TABLE indicador"],
)
def test_financial_formula_compiler_rejects_non_grammar_expressions(formula: str):
    with pytest.raises(FormulaSyntaxError):
        compile_financial_formula(formula)


def test_indicator_thresholds_must_be_complete_and_ordered_for_direction():
    with pytest.raises(ValidationError):
        AdminFinancialIndicatorWrite.model_validate(
            _indicator(umbral_bueno="2", umbral_regular="3", mejor_si_mayor=True)
        )
    with pytest.raises(ValidationError):
        AdminFinancialIndicatorWrite.model_validate(
            _indicator(umbral_bueno="2", mejor_si_mayor=True)
        )

    indicator = AdminFinancialIndicatorWrite.model_validate(
        _indicator(umbral_bueno="3", umbral_regular="2", mejor_si_mayor=True)
    )
    assert indicator.umbral_bueno == Decimal("3")


def test_indicator_validation_flag_is_server_owned():
    with pytest.raises(ValidationError):
        AdminFinancialIndicatorWrite.model_validate(_indicator(formula_validada=True))


def test_concept_validation_rules_are_bounded_by_json_bytes_and_reject_nan():
    with pytest.raises(ValidationError):
        AdminFinancialConceptWrite.model_validate(_concept(regla_validacion={"texto": "ñ" * 4000}))
    with pytest.raises(ValidationError):
        AdminFinancialConceptWrite.model_validate(_concept(regla_validacion={"min": float("nan")}))


def test_admin_can_publish_supported_text_and_percentage_but_cannot_retype_calculation_inputs():
    for data_type in ("PORCENTAJE", "TEXTO"):
        AdminFinancialConceptWrite.model_validate(_concept(tipo_dato=data_type))
    _validate_concept_storage_type(
        "concepts", {"codigo": "TASA_PERSONALIZADA", "tipo_dato": "PORCENTAJE"}
    )
    _validate_concept_storage_type(
        "concepts", {"codigo": "NOTA_PERSONALIZADA", "tipo_dato": "TEXTO"}
    )
    _validate_concept_storage_type("concepts", {"codigo": "EFECTIVO", "tipo_dato": "NUMERICO"})

    with pytest.raises(UnprocessableError, match="cálculos contables"):
        _validate_concept_storage_type("concepts", {"codigo": "EFECTIVO", "tipo_dato": "TEXTO"})


async def test_deactivating_a_reference_fails_closed_when_an_active_formula_is_invalid():
    session = AsyncMock()
    rows = MagicMock()
    rows.mappings.return_value = [{"expression": "TEST_CONCEPT + )"}]
    session.execute.return_value = rows

    with pytest.raises(ConflictError, match="fÃ³rmula activa requiere revisiÃ³n"):
        await _ensure_formula_dependencies_survive(
            session,
            "concepts",
            {"id": uuid4(), "codigo": "TEST_CONCEPT"},
            {"activo": False, "tipo_dato": "TEXTO"},
        )


def test_benchmark_requires_ordered_percentiles_source_sample_and_validity():
    with pytest.raises(ValidationError):
        AdminFinancialBenchmarkWrite.model_validate(_benchmark(percentil_50="1.5"))
    with pytest.raises(ValidationError):
        AdminFinancialBenchmarkWrite.model_validate(_benchmark(cantidad_muestra=0))
    with pytest.raises(ValidationError):
        AdminFinancialBenchmarkWrite.model_validate(_benchmark(fuente="  "))
    with pytest.raises(ValidationError):
        AdminFinancialBenchmarkWrite.model_validate(
            _benchmark(vigente_desde="2026-12-01", vigente_hasta="2026-11-30")
        )
