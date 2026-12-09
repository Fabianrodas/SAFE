"""Financial record endpoints publish closed response contracts in OpenAPI."""

from app.core.config import Settings
from app.main import create_app


def test_financial_record_responses_are_not_untyped_objects() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    operations = {
        ("get", "/api/v1/companies/{company_id}/financial-record-comparison"),
        ("get", "/api/v1/companies/{company_id}/financial-indicator-history"),
        ("put", "/api/v1/companies/{company_id}/financial-drafts"),
        ("get", "/api/v1/me/financial-drafts"),
        ("get", "/api/v1/me/financial-records"),
        ("get", "/api/v1/companies/{company_id}/financial-drafts/{draft_id}"),
        ("get", "/api/v1/companies/{company_id}/financial-records/{record_id}"),
        ("get", "/api/v1/companies/{company_id}/financial-records/{record_id}/history"),
        ("get", "/api/v1/companies/{company_id}/financial-records/{record_id}/indicators"),
        ("post", "/api/v1/companies/{company_id}/financial-drafts/{draft_id}/confirm"),
    }

    open_responses = []
    for method, path in operations:
        responses = schema["paths"][path][method]["responses"]
        success = next(body for code, body in responses.items() if code.startswith("2"))
        response_schema = success["content"]["application/json"]["schema"]
        inspected = (
            response_schema.get("items", {})
            if response_schema.get("type") == "array"
            else response_schema
        )
        if "$ref" not in inspected and not inspected.get("properties"):
            open_responses.append((method.upper(), path, response_schema))

    assert open_responses == []
