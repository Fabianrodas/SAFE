"""Strict contracts for administrator-managed simulation scenarios and rules."""

from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.admin.simulation_catalog_schemas import (
    AdminSimulationResultWrite,
    AdminSimulationScenarioWrite,
    AdminSimulationVariableWrite,
)


def test_scenario_contract_forbids_unknown_and_server_owned_fields() -> None:
    payload = {
        "codigo": "ROADMAP_SCENARIO",
        "nombre": "Escenario roadmap",
        "categoria": "FINANCIERO",
        "activo": False,
    }
    scenario = AdminSimulationScenarioWrite.model_validate(payload)
    assert scenario.codigo == "ROADMAP_SCENARIO"
    with pytest.raises(ValidationError):
        AdminSimulationScenarioWrite.model_validate(payload | {"formula_validada": True})
    with pytest.raises(ValidationError):
        AdminSimulationScenarioWrite.model_validate(payload | {"extra": "forbidden"})


def test_variable_contract_rejects_non_identifier_codes_and_inverted_ranges() -> None:
    payload = {
        "escenario_id": str(uuid4()),
        "codigo": "AMOUNT_1",
        "nombre": "Monto",
        "tipo_dato": "NUMERO",
        "valor_minimo": "1.0000",
        "valor_maximo": "10.0000",
        "obligatoria": True,
        "orden_visualizacion": 1,
        "activo": True,
    }
    variable = AdminSimulationVariableWrite.model_validate(payload)
    assert variable.valor_minimo == 1
    with pytest.raises(ValidationError):
        AdminSimulationVariableWrite.model_validate(payload | {"codigo": "AMOUNT.BAD"})
    with pytest.raises(ValidationError):
        AdminSimulationVariableWrite.model_validate(payload | {"codigo": "__import__"})
    with pytest.raises(ValidationError):
        AdminSimulationVariableWrite.model_validate(
            payload | {"valor_minimo": "11", "valor_maximo": "10"}
        )


def test_result_contract_keeps_formula_validation_and_revision_server_owned() -> None:
    payload = {
        "escenario_id": str(uuid4()),
        "codigo": "TOTAL",
        "nombre": "Total",
        "formula": "AMOUNT * 2",
        "tipo_resultado": "MONEDA",
        "orden_visualizacion": 1,
        "activo": True,
    }
    result = AdminSimulationResultWrite.model_validate(payload)
    assert result.formula == "AMOUNT * 2"
    with pytest.raises(ValidationError):
        AdminSimulationResultWrite.model_validate(payload | {"formula_validada": True})
    with pytest.raises(ValidationError):
        AdminSimulationResultWrite.model_validate(payload | {"version_formula": "8"})
