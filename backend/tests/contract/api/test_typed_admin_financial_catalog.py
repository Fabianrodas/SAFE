"""Admin financial catalog endpoints expose closed contracts in OpenAPI."""

from app.core.config import Settings
from app.main import create_app


def test_financial_catalog_responses_are_closed_and_typed() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("get", "/api/v1/admin/financial-catalog", "200"): "AdminFinancialCatalogResponse",
        (
            "post",
            "/api/v1/admin/financial-catalog/concepts",
            "201",
        ): "AdminFinancialConceptResponse",
        (
            "put",
            "/api/v1/admin/financial-catalog/concepts/{record_id}",
            "200",
        ): "AdminFinancialConceptResponse",
        (
            "post",
            "/api/v1/admin/financial-catalog/cluster-concepts",
            "201",
        ): "AdminFinancialClusterConceptResponse",
        (
            "put",
            "/api/v1/admin/financial-catalog/cluster-concepts/{record_id}",
            "200",
        ): "AdminFinancialClusterConceptResponse",
        (
            "post",
            "/api/v1/admin/financial-catalog/magnitudes",
            "201",
        ): "AdminFinancialMagnitudeResponse",
        (
            "put",
            "/api/v1/admin/financial-catalog/magnitudes/{record_id}",
            "200",
        ): "AdminFinancialMagnitudeResponse",
        (
            "post",
            "/api/v1/admin/financial-catalog/indicators",
            "201",
        ): "AdminFinancialIndicatorResponse",
        (
            "put",
            "/api/v1/admin/financial-catalog/indicators/{record_id}",
            "200",
        ): "AdminFinancialIndicatorResponse",
        (
            "post",
            "/api/v1/admin/financial-catalog/cluster-indicators",
            "201",
        ): "AdminFinancialClusterIndicatorResponse",
        (
            "put",
            "/api/v1/admin/financial-catalog/cluster-indicators/{record_id}",
            "200",
        ): "AdminFinancialClusterIndicatorResponse",
        (
            "post",
            "/api/v1/admin/financial-catalog/benchmarks",
            "201",
        ): "AdminFinancialBenchmarkResponse",
        (
            "put",
            "/api/v1/admin/financial-catalog/benchmarks/{record_id}",
            "200",
        ): "AdminFinancialBenchmarkResponse",
    }

    for (method, path, status), component_name in expected.items():
        response = schema["paths"][path][method]["responses"][status]
        response_schema = response["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith(f"/{component_name}")
        assert schema["components"]["schemas"][component_name].get("additionalProperties") is False

    catalog = schema["components"]["schemas"]["AdminFinancialCatalogResponse"]
    assert set(catalog["properties"]) == {
        "concepts",
        "cluster_concepts",
        "magnitudes",
        "indicators",
        "cluster_indicators",
        "benchmarks",
        "clusters",
        "audits",
        "current_date",
    }
