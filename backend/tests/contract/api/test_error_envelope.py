"""Contrato de errores: forma estable, códigos estables y correlación por request.

El frontend nunca compara mensajes humanos, así que lo que se prueba aquí es el
`code` y la forma del sobre, no la redacción del mensaje.
"""

import uuid

import pytest
from fastapi import FastAPI
from pydantic import BaseModel

from app.core.config import Settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthenticatedError
from tests.conftest import api_client

LOCAL = Settings(_env_file=None)


class Payload(BaseModel):
    nombre: str
    monto: int


def add_failing_routes(app: FastAPI) -> None:
    """Rutas que solo existen en los tests: la app real no expone endpoints de error."""

    @app.get("/api/v1/_test/not-found")
    def not_found() -> None:
        raise NotFoundError("COMPANY_NOT_FOUND", "No encontramos esa empresa.")

    @app.get("/api/v1/_test/forbidden")
    def forbidden() -> None:
        raise ForbiddenError("COMPANY_NOT_OWNED", "No tienes acceso a esta empresa.")

    @app.get("/api/v1/_test/unauthenticated")
    def unauthenticated() -> None:
        raise UnauthenticatedError("SESSION_INVALID", "Tu sesión no es válida.")

    @app.get("/api/v1/_test/conflict")
    def conflict() -> None:
        raise ConflictError(
            "PERIOD_ALREADY_CONFIRMED",
            "El periodo ya fue confirmado.",
            field_errors={"periodo": ["ya confirmado"]},
        )

    @app.get("/api/v1/_test/boom")
    def boom() -> None:
        raise RuntimeError("detalle interno con secreto=abc123")

    @app.post("/api/v1/_test/echo")
    def echo(payload: Payload) -> Payload:
        return payload


@pytest.mark.parametrize(
    ("path", "expected_status", "expected_code"),
    [
        ("/api/v1/_test/not-found", 404, "COMPANY_NOT_FOUND"),
        ("/api/v1/_test/forbidden", 403, "COMPANY_NOT_OWNED"),
        ("/api/v1/_test/unauthenticated", 401, "SESSION_INVALID"),
        ("/api/v1/_test/conflict", 409, "PERIOD_ALREADY_CONFIRMED"),
    ],
)
async def test_application_errors_use_the_standard_envelope(
    path: str, expected_status: int, expected_code: str
) -> None:
    async with api_client(LOCAL, configure=add_failing_routes) as client:
        response = await client.get(path)

    assert response.status_code == expected_status
    body = response.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "field_errors", "request_id"}
    assert body["error"]["code"] == expected_code
    assert body["error"]["message"]
    assert body["error"]["request_id"] == response.headers["x-request-id"]


async def test_field_errors_travel_in_the_envelope() -> None:
    async with api_client(LOCAL, configure=add_failing_routes) as client:
        response = await client.get("/api/v1/_test/conflict")

    assert response.json()["error"]["field_errors"] == {"periodo": ["ya confirmado"]}


async def test_schema_validation_returns_422_with_field_errors() -> None:
    async with api_client(LOCAL, configure=add_failing_routes) as client:
        response = await client.post("/api/v1/_test/echo", json={"monto": "no-es-numero"})

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert set(error["field_errors"]) == {"nombre", "monto"}


async def test_unknown_route_returns_a_stable_code() -> None:
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/no-existe")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


async def test_unhandled_exception_becomes_500_without_leaking_details() -> None:
    async with api_client(LOCAL, configure=add_failing_routes) as client:
        response = await client.get("/api/v1/_test/boom")

    assert response.status_code == 500
    error = response.json()["error"]
    assert error["code"] == "INTERNAL_ERROR"
    assert "secreto" not in response.text
    assert "RuntimeError" not in response.text
    assert error["request_id"] == response.headers["x-request-id"]


async def test_successful_responses_also_carry_the_request_id() -> None:
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert uuid.UUID(response.headers["x-request-id"])


async def test_a_valid_incoming_request_id_is_reused_for_correlation() -> None:
    incoming = str(uuid.uuid4())
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/health", headers={"X-Request-ID": incoming})

    assert response.headers["x-request-id"] == incoming


@pytest.mark.parametrize(
    "hostile",
    [
        "no-es-uuid",
        "../../etc/passwd",
        'x" injected="1',
        "a" * 500,
        "line1\nlevel=CRITICAL",
    ],
)
async def test_a_hostile_incoming_request_id_is_discarded(hostile: str) -> None:
    """Un request id del cliente entra en los logs: no se acepta texto arbitrario."""
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/health", headers={"X-Request-ID": hostile})

    returned = response.headers["x-request-id"]
    assert returned != hostile
    assert uuid.UUID(returned)
