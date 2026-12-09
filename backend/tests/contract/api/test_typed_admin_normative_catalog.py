"""Normative administration endpoints publish closed OpenAPI contracts."""

from app.core.config import Settings
from app.main import create_app


def test_admin_normative_catalog_responses_are_typed_and_closed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("get", "/api/v1/admin/normative-catalog", "200"): "AdminNormativeCatalogResponse",
        ("post", "/api/v1/admin/normative-catalog/norms", "201"): "AdminNormativeNormResponse",
        (
            "put",
            "/api/v1/admin/normative-catalog/norms/{norm_id}",
            "200",
        ): "AdminNormativeNormResponse",
        (
            "post",
            "/api/v1/admin/normative-catalog/obligations",
            "201",
        ): "AdminNormativeObligationResponse",
        (
            "put",
            "/api/v1/admin/normative-catalog/obligations/{obligation_id}",
            "200",
        ): "AdminNormativeObligationResponse",
        (
            "post",
            "/api/v1/admin/normative-catalog/rules",
            "201",
        ): "AdminNormativeRuleResponse",
        (
            "put",
            "/api/v1/admin/normative-catalog/rules/{rule_id}",
            "200",
        ): "AdminNormativeRuleResponse",
        (
            "post",
            "/api/v1/admin/normative-catalog/rules/{rule_id}/submit-review",
            "200",
        ): "AdminNormativeRuleResponse",
        (
            "post",
            "/api/v1/admin/normative-catalog/rules/{rule_id}/review",
            "200",
        ): "AdminNormativeRuleResponse",
        (
            "post",
            "/api/v1/admin/normative-catalog/rules/{rule_id}/publish",
            "200",
        ): "AdminNormativeRuleResponse",
        (
            "post",
            "/api/v1/admin/normative-catalog/parameters",
            "201",
        ): "AdminNormativeParameterResponse",
        (
            "put",
            "/api/v1/admin/normative-catalog/parameters/{param_id}",
            "200",
        ): "AdminNormativeParameterResponse",
    }

    for (method, path, status), component_name in expected.items():
        response = schema["paths"][path][method]["responses"][status]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component_name}")
        assert schema["components"]["schemas"][component_name].get("additionalProperties") is False

    catalog = schema["components"]["schemas"]["AdminNormativeCatalogResponse"]
    assert set(catalog["properties"]) == {
        "norms",
        "obligations",
        "rules",
        "parameters",
        "audits",
        "formulas_require_expert_review",
        "current_date",
    }
