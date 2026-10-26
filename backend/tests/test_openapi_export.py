"""Tests for the deterministic local OpenAPI exporter."""

import importlib
import json
import sys

import app
from app import core as app_core
from app.core.config import Settings
from app.db import session as db_session
from scripts import export_openapi


def test_exported_schema_contains_company_dashboard_and_diagnostic() -> None:
    schema = export_openapi.build_openapi_schema()

    assert schema["openapi"] == "3.1.0"
    assert "/api/v1/companies/{company_id}/dashboard" in schema["paths"]
    assert "/api/v1/companies/{company_id}/diagnostic" in schema["paths"]

    dashboard_schema = schema["paths"]["/api/v1/companies/{company_id}/dashboard"]["get"]
    assert dashboard_schema["responses"]["200"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/CompanyDashboardResponse"
    }

    models = schema["components"]["schemas"]
    assert set(models["CompanyDashboardResponse"]["properties"]) == {
        "company_id",
        "financial",
        "kpis",
        "indicators",
        "obligations",
    }
    assert models["CompanyDashboardResponse"]["properties"]["financial"] == {
        "$ref": "#/components/schemas/CompanyDashboardFinancial"
    }
    assert models["CompanyDashboardFinancial"]["properties"]["trend"]["items"] == {
        "$ref": "#/components/schemas/CompanyDashboardTrendPoint"
    }
    assert models["CompanyDashboardResponse"]["properties"]["kpis"] == {
        "$ref": "#/components/schemas/CompanyDashboardKpis"
    }
    assert models["CompanyDashboardKpis"]["properties"]["next_obligation"]["anyOf"][0] == {
        "$ref": "#/components/schemas/CompanyDashboardObligation"
    }
    assert models["CompanyDashboardResponse"]["properties"]["indicators"]["items"] == {
        "$ref": "#/components/schemas/CompanyDashboardIndicator"
    }
    assert models["CompanyDashboardResponse"]["properties"]["obligations"] == {
        "$ref": "#/components/schemas/CompanyDashboardObligations"
    }


def test_exported_schema_contains_admin_tutorial_catalog_response() -> None:
    schema = export_openapi.build_openapi_schema()
    operation = schema["paths"]["/api/v1/admin/tutorials"]["get"]
    response = operation["responses"]["200"]["content"]["application/json"]["schema"]

    assert response == {"$ref": "#/components/schemas/AdminTutorialCatalogResponse"}
    models = schema["components"]["schemas"]
    catalog = models["AdminTutorialCatalogResponse"]["properties"]
    assert catalog["modules"]["items"] == {
        "$ref": "#/components/schemas/AdminTutorialModuleResponse"
    }
    assert catalog["tutorials"]["items"] == {
        "$ref": "#/components/schemas/AdminTutorialResponse"
    }
    assert catalog["audits"]["items"] == {
        "$ref": "#/components/schemas/AdminTutorialAuditResponse"
    }
    module_properties = models["AdminTutorialModuleResponse"]["properties"]
    assert set(module_properties) == {
        "codigo",
        "nombre",
        "descripcion",
        "activo",
    }
    assert module_properties["descripcion"]["anyOf"] == [
        {"type": "string"},
        {"type": "null"},
    ]
    audit_properties = models["AdminTutorialAuditResponse"]["properties"]
    assert set(audit_properties) == {
        "id",
        "usuario_id",
        "registro_id",
        "accion",
        "valores_anteriores",
        "valores_nuevos",
        "created_at",
    }
    assert audit_properties["accion"]["enum"] == ["INSERT", "UPDATE", "DELETE"]
    assert audit_properties["usuario_id"]["anyOf"][-1] == {"type": "null"}
    assert audit_properties["valores_anteriores"]["anyOf"][-1] == {"type": "null"}
    assert audit_properties["valores_nuevos"]["anyOf"][-1] == {"type": "null"}


def test_schema_serialization_is_stable() -> None:
    first = export_openapi.serialize_openapi_schema(export_openapi.build_openapi_schema())
    second = export_openapi.serialize_openapi_schema(export_openapi.build_openapi_schema())

    assert first == second
    assert first.endswith(b"\n")
    assert json.loads(first)["openapi"] == "3.1.0"


def test_fresh_export_import_ignores_hostile_database_settings(monkeypatch) -> None:
    def fail_if_called(*args, **kwargs):
        raise AssertionError("OpenAPI export must not initialize database resources")

    real_get_settings = app_core.config.get_settings
    hostile_settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql://attacker:secret@production.invalid/safe",
    )
    monkeypatch.setattr(app_core.config, "get_settings", lambda: hostile_settings)
    monkeypatch.setattr(db_session, "create_db_engine", fail_if_called)
    monkeypatch.setattr(db_session, "create_session_factory", fail_if_called)
    monkeypatch.delitem(sys.modules, "app.main", raising=False)
    monkeypatch.setattr(app, "main", None, raising=False)

    reloaded_exporter = importlib.reload(export_openapi)
    try:
        schema = reloaded_exporter.build_openapi_schema()
    finally:
        fresh_main = sys.modules.get("app.main")
        if fresh_main is not None:
            fresh_main.get_settings = real_get_settings

    assert schema["openapi"] == "3.1.0"
