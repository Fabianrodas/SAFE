"""Plan management and role permissions publish closed OpenAPI contracts."""

from app.core.config import Settings
from app.main import create_app


def test_admin_plan_responses_are_typed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("get", "/api/v1/admin/plans", "200"): "AdminPlansCatalogResponse",
        ("post", "/api/v1/admin/plans", "201"): "AdminPlanResponse",
        ("put", "/api/v1/admin/plans/{plan_id}", "200"): "AdminPlanResponse",
        ("get", "/api/v1/admin/roles/permissions", "200"): "AdminRolePermissionsResponse",
    }

    for (method, path, status), component in expected.items():
        response = schema["paths"][path][method]["responses"][status]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component}")
        assert schema["components"]["schemas"][component].get("additionalProperties") is False

    plan = schema["components"]["schemas"]["AdminPlanResponse"]
    assert set(plan["properties"]) == {
        "id",
        "codigo",
        "nombre",
        "descripcion",
        "precio_mensual",
        "moneda",
        "dias_prueba",
        "nivel_soporte",
        "renovacion_automatica_default",
        "orden_visualizacion",
        "activo",
        "disponible_venta",
        "disponible_comercialmente",
        "updated_at",
        "users",
        "suscripciones_protegidas",
        "current_users",
        "current_subscriptions",
        "trial_users",
        "trial_subscriptions",
        "scheduled_users",
        "scheduled_subscriptions",
        "historical_users",
        "pagos_pendientes",
        "modules",
        "limits",
    }
