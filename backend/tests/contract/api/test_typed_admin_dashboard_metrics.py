"""Admin dashboard metrics expose a closed OpenAPI response contract."""

from app.core.config import Settings
from app.main import create_app


def test_admin_dashboard_metrics_response_is_typed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    response = schema["paths"]["/api/v1/admin/dashboard-metrics"]["get"]["responses"]["200"]
    response_schema = response["content"]["application/json"]["schema"]

    assert response_schema["$ref"].endswith("/AdminDashboardMetricsResponse")
    model = schema["components"]["schemas"]["AdminDashboardMetricsResponse"]
    assert set(model["properties"]) == {"totals", "monthly", "comparisons"}
    totals = schema["components"]["schemas"]["AdminDashboardTotals"]
    assert set(totals["properties"]) == {
        "active_users",
        "registered_companies",
        "active_subscriptions",
        "trial_subscriptions",
        "simulated_subscriptions",
        "validated_professionals",
    }
    month = schema["components"]["schemas"]["AdminDashboardMonthlyMetrics"]
    assert set(month["properties"]) == {
        "month",
        "registrations",
        "eligible_company_registrations",
        "paid_conversions",
        "paid_subscriptions",
        "trial_subscriptions",
        "simulated_subscriptions",
    }
