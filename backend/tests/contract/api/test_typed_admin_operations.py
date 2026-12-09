"""Admin operations and security endpoints publish typed response contracts."""

from app.core.config import Settings
from app.main import create_app


def test_admin_operations_and_alerts_responses_are_typed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("get", "/api/v1/admin/operations-audit"): "AdminOperationsAuditResponse",
        ("get", "/api/v1/admin/security-alerts"): "AdminSecurityAlertsResponse",
        (
            "post",
            "/api/v1/admin/operations-audit/incidents/{incident_id}/resolve",
        ): "AdminOperationalIncidentResponse",
    }

    for (method, path), component in expected.items():
        response = schema["paths"][path][method]["responses"]["200"]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component}")
        model = schema["components"]["schemas"][component]
        assert model.get("additionalProperties") is False

    operations = schema["components"]["schemas"]["AdminOperationsAuditResponse"]
    assert set(operations["properties"]) == {
        "incidents",
        "logs",
        "audits",
        "has_more",
        "totals",
        "total",
        "filter_options",
        "next_cursor",
    }
    alerts = schema["components"]["schemas"]["AdminSecurityAlertsResponse"]
    assert set(alerts["properties"]) == {"ventana_minutos", "umbral_intentos", "items"}
