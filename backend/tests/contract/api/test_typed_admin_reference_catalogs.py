"""Master and simulation catalog endpoints publish closed OpenAPI responses."""

from app.core.config import Settings
from app.main import create_app


def test_admin_master_catalog_responses_are_typed_and_closed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("get", "/api/v1/admin/master-catalog", "200"): "AdminMasterCatalogResponse",
        (
            "post",
            "/api/v1/admin/master-catalog/{collection}",
            "201",
        ): "AdminMasterRecordResponse",
        (
            "put",
            "/api/v1/admin/master-catalog/{collection}/{record_id}",
            "200",
        ): "AdminMasterRecordResponse",
    }

    for (method, path, status), component_name in expected.items():
        response = schema["paths"][path][method]["responses"][status]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component_name}")
        component = schema["components"]["schemas"][component_name]
        if component_name == "AdminMasterRecordResponse":
            branches = component["anyOf"]
            assert len(branches) == 5
            for branch in branches:
                branch_name = branch["$ref"].rsplit("/", maxsplit=1)[-1]
                assert (
                    schema["components"]["schemas"][branch_name].get("additionalProperties")
                    is False
                )
        else:
            assert component.get("additionalProperties") is False

    catalog = schema["components"]["schemas"]["AdminMasterCatalogResponse"]
    assert set(catalog["properties"]) == {
        "clusters",
        "activities",
        "structures",
        "taxpayer_types",
        "specialties",
        "audits",
    }


def test_admin_simulation_catalog_responses_are_typed_and_closed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("get", "/api/v1/admin/simulation-catalog", "200"): "AdminSimulationCatalogResponse",
        (
            "post",
            "/api/v1/admin/simulation-catalog/scenarios",
            "201",
        ): "AdminSimulationScenarioResponse",
        (
            "put",
            "/api/v1/admin/simulation-catalog/scenarios/{scenario_id}",
            "200",
        ): "AdminSimulationScenarioResponse",
        (
            "post",
            "/api/v1/admin/simulation-catalog/variables",
            "201",
        ): "AdminSimulationVariableResponse",
        (
            "put",
            "/api/v1/admin/simulation-catalog/variables/{variable_id}",
            "200",
        ): "AdminSimulationVariableResponse",
        (
            "post",
            "/api/v1/admin/simulation-catalog/results",
            "201",
        ): "AdminSimulationResultResponse",
        (
            "put",
            "/api/v1/admin/simulation-catalog/results/{result_id}",
            "200",
        ): "AdminSimulationResultResponse",
    }

    for (method, path, status), component_name in expected.items():
        response = schema["paths"][path][method]["responses"][status]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component_name}")
        assert schema["components"]["schemas"][component_name].get("additionalProperties") is False

    catalog = schema["components"]["schemas"]["AdminSimulationCatalogResponse"]
    assert set(catalog["properties"]) == {"scenarios", "audits"}
