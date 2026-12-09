"""PROD-18: invariantes de seguridad sobre el inventario completo de rutas.

Una ruta nueva que olvide sesión, CSRF, `extra="forbid"` o un tope de
paginación hace fallar este archivo en lugar de llegar a producción.
"""

import re
import typing
from collections.abc import Iterator

import pytest
from fastapi.routing import APIRoute
from pydantic import BaseModel

from app.api.v1.auth import require_authenticated_session, require_current_session
from app.core.config import Settings
from app.core.csrf import require_csrf_token
from app.main import create_app

API = "/api/v1"

# Única lista de rutas sin sesión. Agregar una exige justificarla aquí.
PUBLIC_ROUTES = {
    ("GET", "/api/v1/health"),
    ("GET", "/api/v1/health/ready"),
    ("GET", "/api/v1/security/csrf-token"),
    ("GET", "/api/v1/catalogs/company-onboarding"),
    ("GET", "/api/v1/legal/documents/current"),
    ("GET", "/api/v1/public/plans"),
    ("POST", "/api/v1/public/contact-requests"),
    ("POST", "/api/v1/auth/register"),
    ("POST", "/api/v1/auth/verify-email"),
    ("POST", "/api/v1/auth/password/forgot"),
    ("POST", "/api/v1/auth/password/reset"),
    ("POST", "/api/v1/auth/activate-collaborator"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/professional-applications"),
    # Autenticado por firma HMAC del proveedor, no por cookie (solo SAFE_MOCK local).
    ("POST", "/api/v1/webhooks/payments/{provider}"),
}
# Mutaciones sin CSRF: no usan la cookie de sesión como credencial. El registro y
# la verificación no crean sesión; el webhook se autentica por firma.
MUTATIONS_WITHOUT_CSRF = {
    ("POST", "/api/v1/public/contact-requests"),
    ("POST", "/api/v1/auth/register"),
    ("POST", "/api/v1/auth/verify-email"),
    ("POST", "/api/v1/webhooks/payments/{provider}"),
}
MAX_PAGE_SIZE = 100
SENSITIVE_PROPERTY = re.compile(
    r"^(password|password_hash|token_hash|.*_secret(_enc)?|mfa_secret.*|session_token)$"
)


def _routes(settings: Settings | None = None) -> Iterator[tuple[str, APIRoute]]:
    app = create_app(settings or Settings(_env_file=None, environment="test"))
    for route in app.routes:
        if isinstance(route, APIRoute):
            yield route.path, route
        elif hasattr(route, "original_router"):
            for nested in route.original_router.routes:
                if isinstance(nested, APIRoute):
                    yield API + nested.path, nested


def _dependencies(dependant, found: set) -> set:
    for dependency in dependant.dependencies:
        found.add(dependency.call)
        _dependencies(dependency, found)
    return found


ROUTES = [
    (method, path, route) for path, route in _routes() for method in sorted(route.methods or [])
]


def test_local_email_verification_route_is_only_mounted_in_local() -> None:
    routes = {
        ("GET", "/api/v1/dev/correos/verificacion"),
        ("GET", "/api/v1/dev/correos/activacion-colaborador"),
        ("GET", "/api/v1/dev/correos/restablecimiento"),
        ("GET", "/api/v1/dev/correos/aviso-postulacion"),
    }
    local_routes = {
        (method, path)
        for path, route in _routes(
            Settings(_env_file=None, environment="local", dev_mailbox_enabled=True)
        )
        for method in sorted(route.methods or [])
    }
    test_routes = {
        (method, path)
        for path, route in _routes(Settings(_env_file=None, environment="test"))
        for method in sorted(route.methods or [])
    }

    assert routes <= local_routes
    assert routes.isdisjoint(test_routes)


def test_inventory_is_not_empty() -> None:
    assert len(ROUTES) > 140


def test_every_non_public_route_requires_a_session() -> None:
    unprotected = sorted(
        (method, path)
        for method, path, route in ROUTES
        if not (
            {require_current_session, require_authenticated_session}
            & _dependencies(route.dependant, set())
        )
        and (method, path) not in PUBLIC_ROUTES
    )
    assert unprotected == []


def test_public_allowlist_has_no_stale_entries() -> None:
    present = {(method, path) for method, path, _ in ROUTES}
    assert PUBLIC_ROUTES - present == set()


def test_every_mutation_requires_csrf_unless_explicitly_exempt() -> None:
    missing = sorted(
        (method, path)
        for method, path, route in ROUTES
        if method in {"POST", "PUT", "PATCH", "DELETE"}
        and require_csrf_token not in _dependencies(route.dependant, set())
        and (method, path) not in MUTATIONS_WITHOUT_CSRF
    )
    assert missing == []


def _models(annotation: object, seen: set[type[BaseModel]]) -> set[type[BaseModel]]:
    if (
        isinstance(annotation, type)
        and issubclass(annotation, BaseModel)
        and annotation not in seen
    ):
        seen.add(annotation)
        for field in annotation.model_fields.values():
            _models(field.annotation, seen)
    for argument in typing.get_args(annotation):
        _models(argument, seen)
    return seen


def test_request_bodies_reject_unknown_fields() -> None:
    """Sin `extra="forbid"` un cliente podría colar estado, dueño o precio (mass assignment)."""
    permissive: set[str] = set()
    checked: set[type[BaseModel]] = set()
    for _method, path, route in ROUTES:
        if route.body_field is None:
            continue
        for model in _models(route.body_field.field_info.annotation, set()):
            checked.add(model)
            if model.model_config.get("extra") != "forbid":
                permissive.add(f"{model.__module__}.{model.__name__} ({path})")
    assert len(checked) > 50
    assert sorted(permissive) == []


@pytest.mark.parametrize("name", ["page_size", "limit"])
def test_pagination_is_bounded(name: str) -> None:
    unbounded = []
    for method, path, route in ROUTES:
        for param in route.dependant.query_params:
            if param.name != name:
                continue
            limits = [m.le for m in param.field_info.metadata if getattr(m, "le", None) is not None]
            if not limits or max(limits) > MAX_PAGE_SIZE:
                unbounded.append((method, path, limits))
    assert unbounded == []


def test_no_response_schema_exposes_secrets() -> None:
    schema = create_app(Settings(_env_file=None)).openapi()
    exposed = []
    for name, component in schema["components"]["schemas"].items():
        for prop in component.get("properties", {}):
            if SENSITIVE_PROPERTY.match(prop):
                exposed.append(f"{name}.{prop}")
    # Las contraseñas solo pueden aparecer en modelos de entrada (Request/Body/Patch).
    exposed = [e for e in exposed if not re.search(r"(Request|Body|Patch|Create|Change)\.", e)]
    assert exposed == []


def test_cash_flow_mutations_publish_closed_response_schemas() -> None:
    schema = create_app(Settings(_env_file=None, environment="test")).openapi()
    expected = {
        ("put", "/api/v1/companies/{company_id}/cash-flow/opening-balance"),
        ("post", "/api/v1/companies/{company_id}/cash-flow/movements"),
        ("patch", "/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}"),
        ("patch", "/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/cancel"),
        ("post", "/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/settlements"),
        (
            "post",
            "/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/settlements/{execution_id}/reverse",
        ),
    }

    open_responses = []
    for method, path in expected:
        response = schema["paths"][path][method]["responses"]["200" if method != "post" else "201"]
        response_schema = response["content"]["application/json"]["schema"]
        if not ("$ref" in response_schema or response_schema.get("type") == "array"):
            open_responses.append((method.upper(), path, response_schema))

    assert open_responses == []
