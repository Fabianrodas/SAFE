"""El access log debe ser correlacionable y no debe registrar datos del cliente."""

import logging
import uuid

import pytest

from app.core.config import Settings
from tests.conftest import api_client

LOCAL = Settings(_env_file=None)


def last_completed_request(caplog: pytest.LogCaptureFixture) -> logging.LogRecord:
    records = [r for r in caplog.records if getattr(r, "event", None) == "request_completed"]
    assert records, "el middleware no emitió ningún evento request_completed"
    return records[-1]


async def test_access_log_records_route_status_and_duration(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    context = last_completed_request(caplog).context
    assert context["method"] == "GET"
    assert context["route"] == "/api/v1/health"
    assert context["status"] == 200
    assert context["duration_ms"] >= 0


async def test_access_log_is_emitted_for_error_responses_too(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    async with api_client(LOCAL) as client:
        await client.get("/api/v1/no-existe")

    assert last_completed_request(caplog).context["status"] == 404


async def test_access_log_never_records_headers_or_body(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Cabeceras y cuerpo pueden traer cookies, tokens o datos financieros."""
    caplog.set_level(logging.INFO)
    async with api_client(LOCAL) as client:
        await client.get(
            "/api/v1/health",
            headers={"Authorization": "Bearer token-secreto", "Cookie": "safe_session=abc"},
        )

    context = last_completed_request(caplog).context
    assert set(context) == {"method", "path", "route", "status", "duration_ms"}
    assert "token-secreto" not in str(context)


async def test_the_logged_request_id_matches_the_response_header(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Sin esta correlación, un log no sirve para investigar un error reportado."""
    caplog.set_level(logging.INFO)
    incoming = str(uuid.uuid4())
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/health", headers={"X-Request-ID": incoming})

    assert response.headers["x-request-id"] == incoming
    from app.core.logging import JsonFormatter

    formatted = JsonFormatter().format(last_completed_request(caplog))
    assert incoming in formatted


async def test_route_template_replaces_ids_to_keep_log_cardinality_low(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Un id por empresa en el campo `route` haría inútil cualquier agregación."""
    from fastapi import FastAPI

    def add_route(app: FastAPI) -> None:
        @app.get("/api/v1/empresas/{empresa_id}/periodos/{periodo}")
        def detalle(empresa_id: str, periodo: str) -> dict[str, str]:
            return {"empresa_id": empresa_id, "periodo": periodo}

    caplog.set_level(logging.INFO)
    async with api_client(LOCAL, configure=add_route) as client:
        await client.get("/api/v1/empresas/8f14e45f-ea/periodos/2026-01")

    context = last_completed_request(caplog).context
    assert context["route"] == "/api/v1/empresas/{empresa_id}/periodos/{periodo}"
    assert context["path"] == "/api/v1/empresas/{empresa_id}/periodos/{periodo}"
