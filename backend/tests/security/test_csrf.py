"""CSRF de doble envío: la cookie de sesión no basta para autorizar una mutación.

La protección aplica solo cuando la petición llega con cookie de sesión, que es
el único caso en que un sitio ajeno podría provocar una mutación autenticada sin
poder leer la respuesta.
"""

import pytest
from fastapi import Depends, FastAPI
from pydantic import ValidationError

from app.core.config import Settings
from app.core.csrf import require_csrf
from tests.conftest import api_client

LOCAL = Settings(_env_file=None)
SESSION_COOKIE = LOCAL.session_cookie_name
CSRF_COOKIE = LOCAL.csrf_cookie_name
CSRF_HEADER = "X-CSRF-Token"

TOKEN = "z" * 43
OTRO_TOKEN = "z" * 42 + "y"


def add_protected_routes(app: FastAPI) -> None:
    @app.post("/api/v1/_test/mutar", dependencies=[Depends(require_csrf)])
    def mutar() -> dict[str, str]:
        return {"resultado": "ok"}

    @app.get("/api/v1/_test/leer", dependencies=[Depends(require_csrf)])
    def leer() -> dict[str, str]:
        return {"resultado": "ok"}


async def test_csrf_token_endpoint_issues_a_readable_cookie() -> None:
    async with api_client(LOCAL) as client:
        response = await client.get("/api/v1/security/csrf-token")

    assert response.status_code == 200
    token = response.json()["csrf_token"]
    assert len(token) >= 32
    assert client.cookies.get(CSRF_COOKIE) == token

    cookie_header = response.headers["set-cookie"].lower()
    # Debe ser legible por el JavaScript del frontend para poder reenviarla.
    assert "httponly" not in cookie_header
    assert "samesite=lax" in cookie_header
    assert "path=/" in cookie_header


async def test_a_mutation_with_matching_cookie_and_header_passes() -> None:
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        client.cookies.set(SESSION_COOKIE, "sesion-simulada")
        client.cookies.set(CSRF_COOKIE, TOKEN)
        response = await client.post("/api/v1/_test/mutar", headers={CSRF_HEADER: TOKEN})

    assert response.status_code == 200


async def test_a_mutation_without_the_header_is_refused() -> None:
    """Es exactamente lo que puede hacer un formulario en un sitio ajeno."""
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        client.cookies.set(SESSION_COOKIE, "sesion-simulada")
        client.cookies.set(CSRF_COOKIE, TOKEN)
        response = await client.post("/api/v1/_test/mutar")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_TOKEN_MISSING"


async def test_a_mutation_with_a_mismatched_token_is_refused() -> None:
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        client.cookies.set(SESSION_COOKIE, "sesion-simulada")
        client.cookies.set(CSRF_COOKIE, TOKEN)
        response = await client.post("/api/v1/_test/mutar", headers={CSRF_HEADER: OTRO_TOKEN})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_TOKEN_INVALID"


async def test_a_header_without_the_cookie_is_refused() -> None:
    """Sin la cookie no hay doble envío que comparar."""
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        client.cookies.set(SESSION_COOKIE, "sesion-simulada")
        response = await client.post("/api/v1/_test/mutar", headers={CSRF_HEADER: TOKEN})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_TOKEN_MISSING"


async def test_requests_without_a_session_cookie_are_not_blocked() -> None:
    """Sin cookie de sesión no hay autenticación implícita que abusar."""
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        response = await client.post("/api/v1/_test/mutar")

    assert response.status_code == 200


async def test_safe_methods_are_never_blocked() -> None:
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        client.cookies.set(SESSION_COOKIE, "sesion-simulada")
        response = await client.get("/api/v1/_test/leer")

    assert response.status_code == 200


def test_samesite_none_requires_secure_cookies() -> None:
    """`SameSite=None` sin `Secure` deja la cookie viajar en claro."""
    with pytest.raises(ValidationError, match="Secure"):
        Settings(_env_file=None, cookie_samesite="none", cookie_secure_override=False)


def test_cookies_are_secure_outside_local_by_default() -> None:
    assert Settings(_env_file=None).cookie_secure is False
    produccion = Settings(
        _env_file=None,
        environment="production",
        payment_provider="NONE",
        email_backend="smtp",
        smtp_host="smtp.example.org",
        email_from="no-reply@example.org",
        database_url="postgresql://safe_app:x@db:5432/safe",
        cors_origins=["https://app.safe.ec"],
        mfa_encryption_key="test-only-key-that-is-at-least-32-characters-long",
        upload_storage_backend="s3",
        upload_s3_bucket="safe-private-test",
        clamd_host="clamav-test.internal",
    )
    assert produccion.cookie_secure is True


async def test_token_is_stable_so_concurrent_mutations_do_not_invalidate_each_other() -> None:
    async with api_client(LOCAL, configure=add_protected_routes) as client:
        first = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        second = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        client.cookies.set(SESSION_COOKIE, "sesion-simulada")
        earlier = await client.post("/api/v1/_test/mutar", headers={CSRF_HEADER: first})
        later = await client.post("/api/v1/_test/mutar", headers={CSRF_HEADER: second})

    assert first == second
    assert earlier.status_code == later.status_code == 200


async def test_a_malformed_cookie_is_replaced() -> None:
    async with api_client(LOCAL) as client:
        client.cookies.set(CSRF_COOKIE, OTRO_TOKEN[:10])
        issued = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]

    assert len(issued) >= 32
