"""Company activation and JSON exports publish typed OpenAPI responses."""

from app.core.config import Settings
from app.main import create_app


def test_activation_and_export_responses_are_typed_and_closed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        (
            "post",
            "/api/v1/companies/{company_id}/activate",
            "200",
        ): "CompanyActivationResponse",
        ("get", "/api/v1/account/export", "200"): "AccountExportResponse",
        (
            "get",
            "/api/v1/companies/{company_id}/exports/{kind}",
            "200",
        ): "CompanyExportResponse",
    }

    for (method, path, status), component_name in expected.items():
        response = schema["paths"][path][method]["responses"][status]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component_name}")

    schemas = schema["components"]["schemas"]
    assert schemas["CompanyActivationResponse"].get("additionalProperties") is False
    assert schemas["AccountExportResponse"].get("additionalProperties") is False
    company_export_branches = schemas["CompanyExportResponse"]["oneOf"]
    assert len(company_export_branches) == 3
    for branch in company_export_branches:
        branch_name = branch["$ref"].rsplit("/", maxsplit=1)[-1]
        assert schemas[branch_name].get("additionalProperties") is False
