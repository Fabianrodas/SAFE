"""PROD-18: barrido adversarial de toda la API.

Para cada perfil autenticado se recorren *todas* las rutas con identificadores
inexistentes o malformados, cuerpos vacíos u hostiles y búsquedas con
metacaracteres SQL. Ninguna combinación puede producir un 5xx: un error del
cliente debe responderse como 4xx, nunca como fallo del servidor.
"""

import re
from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_admin_user_management import _admin_session, _login_admin
from tests.integration.api.test_auth_sessions import cleanup_user, csrf_token
from tests.integration.api.test_collaborator_profile import _cleanup as _cleanup_profile
from tests.integration.api.test_collaborator_profile import _create_identity
from tests.integration.api.test_collaborator_profile import _login as _login_collaborator
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import _register_company

API = "/api/v1"
MUTATING = {"POST", "PUT", "PATCH", "DELETE"}
# Cierran la sesión o la reemplazan: se excluyen para no invalidar el resto del barrido.
SESSION_ENDING = {
    ("POST", "/api/v1/auth/logout"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/account/password/change"),
}
HOSTILE_STRINGS = ["' OR '1'='1", "%_\\", "<script>alert(1)</script>", "a" * 5000, "\u0000"]
HOSTILE_BODIES: list[object] = [
    {},
    [],
    {"estado": "ADMIN", "usuario_id": str(uuid4()), "role": "ADMIN", "is_admin": True},
    {"page_size": 10**9, "monto": -1, "fecha": "9999-99-99"},
    "not-json",
]


def _routes(app: FastAPI) -> Iterator[tuple[str, APIRoute]]:
    for route in app.routes:
        if isinstance(route, APIRoute):
            yield "", route
        elif hasattr(route, "original_router"):
            for nested in route.original_router.routes:
                if isinstance(nested, APIRoute):
                    yield API, nested


def _fill(path: str, value: str) -> str:
    return re.sub(r"\{[^}]+\}", value, path)


SENT: dict[str, int] = {}
UNAUTHENTICATED: dict[str, int] = {}


async def _sweep(client, csrf: str, app: FastAPI, label: str) -> list[str]:
    failures: list[str] = []
    SENT[label] = 0
    UNAUTHENTICATED[label] = 0
    headers = {"X-CSRF-Token": csrf}
    for prefix, route in _routes(app):
        template = prefix + route.path
        for method in sorted(route.methods or []):
            if (method, template) in SESSION_ENDING:
                continue
            ids = [str(uuid4()), "not-a-uuid", "..%2f..%2fetc"] if "{" in template else [""]
            for identifier in ids:
                path = _fill(template, identifier) if identifier else template
                if method == "GET":
                    queries = [{}] + [
                        {"q": value, "page": "-1", "page_size": "0"} for value in HOSTILE_STRINGS
                    ]
                    for params in queries:
                        response = await client.get(path, params=params)
                        SENT[label] += 1
                        UNAUTHENTICATED[label] += response.status_code == 401
                        if response.status_code >= 500:
                            failures.append(
                                f"{label} GET {path} {params!r} -> {response.status_code}"
                            )
                elif method in MUTATING:
                    bodies = HOSTILE_BODIES if route.body_field is not None else [None]
                    for body in bodies:
                        kwargs: dict[str, object] = {"headers": headers}
                        if isinstance(body, str):
                            kwargs["content"] = body
                            kwargs["headers"] = headers | {"Content-Type": "application/json"}
                        elif body is not None:
                            kwargs["json"] = body
                        response = await client.request(method, path, **kwargs)
                        SENT[label] += 1
                        UNAUTHENTICATED[label] += response.status_code == 401
                        if response.status_code >= 500:
                            failures.append(
                                f"{label} {method} {path} {str(body)[:60]!r} "
                                f"-> {response.status_code}"
                            )
    return failures


def _settings(url: str) -> Settings:
    return Settings(_env_file=None, database_url=url, cookie_secure_override=False)


@pytest.mark.asyncio
async def test_no_route_answers_5xx_to_hostile_input_for_any_profile(
    migrated_database: str, db_session: AsyncSession
) -> None:
    company_user, company_email = await create_company_user(db_session)
    collaborator_id, collaborator_email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    admin_id, admin_settings, credentials = await _admin_session(migrated_database, db_session)
    company_id: str | None = None
    failures: list[str] = []
    try:
        async with api_client(_settings(migrated_database)) as anonymous:
            csrf = await csrf_token(anonymous)
            app = anonymous._transport.app  # type: ignore[attr-defined]
            failures += await _sweep(anonymous, csrf, app, "ANON")

        async with api_client(_settings(migrated_database)) as company:
            company_id, csrf = await _register_company(db_session, company, company_email)
            app = company._transport.app  # type: ignore[attr-defined]
            failures += await _sweep(company, csrf, app, "EMPRESA")

        async with api_client(_settings(migrated_database)) as collaborator:
            csrf = await _login_collaborator(collaborator, collaborator_email)
            app = collaborator._transport.app  # type: ignore[attr-defined]
            failures += await _sweep(collaborator, csrf, app, "COLABORADOR")

        admin_email, secret = credentials.split("|", maxsplit=1)
        async with api_client(admin_settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            app = admin._transport.app  # type: ignore[attr-defined]
            failures += await _sweep(admin, csrf, app, "ADMIN")
    finally:
        await _cleanup_registration(db_session, company_user, company_id)
        await _cleanup_profile(
            db_session,
            user_ids=[collaborator_id],
            application_ids=[application_id] if application_id else [],
        )
        for user_id in (company_user, admin_id):
            if await db_session.scalar(
                text("SELECT 1 FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
            ):
                await cleanup_user(db_session, UUID(str(user_id)))

    # Protege contra un barrido vacío que pasaría sin probar nada.
    assert all(SENT.get(label, 0) > 400 for label in ("ANON", "EMPRESA", "COLABORADOR", "ADMIN")), (
        SENT
    )
    # La sesión debe seguir viva todo el barrido: si no, solo se probaría el 401.
    for label in ("EMPRESA", "COLABORADOR", "ADMIN"):
        assert UNAUTHENTICATED[label] < SENT[label] * 0.2, (label, UNAUTHENTICATED[label])
    assert failures == [], "\n".join(failures[:40])
