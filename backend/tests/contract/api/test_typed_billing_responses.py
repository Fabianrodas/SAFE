"""Los flujos de pago publican contratos de salida concretos en OpenAPI."""

from app.core.config import Settings
from app.main import create_app


def test_billing_responses_are_not_untyped_objects() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    operations = {
        ("get", "/api/v1/public/plans"),
        ("get", "/api/v1/me/entitlements"),
        ("get", "/api/v1/me/payments"),
        ("get", "/api/v1/me/subscription"),
        ("patch", "/api/v1/me/subscription/renewal"),
        ("post", "/api/v1/me/subscription/cancel"),
        ("post", "/api/v1/me/subscription/change-plan"),
        ("delete", "/api/v1/me/subscription/change-plan"),
        ("post", "/api/v1/me/subscription/checkout-intents"),
        ("get", "/api/v1/me/payment-methods"),
        ("post", "/api/v1/me/payment-methods"),
        ("patch", "/api/v1/me/payment-methods/{method_id}/default"),
        ("patch", "/api/v1/me/payment-methods/{method_id}/expiration"),
        ("delete", "/api/v1/me/payment-methods/{method_id}"),
        ("post", "/api/v1/webhooks/payments/{provider}"),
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
