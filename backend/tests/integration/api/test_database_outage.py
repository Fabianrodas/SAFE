"""PROD-16: una caída de PostgreSQL se informa como 503 recuperable, no como 500."""

import pytest
import sqlalchemy.exc

from app.core.config import Settings
from app.core.errors import is_database_unavailable
from tests.conftest import api_client

UNREACHABLE = "postgresql://safe_app:secret-pass@127.0.0.1:1/safe"


@pytest.mark.asyncio
async def test_endpoints_answer_503_with_retry_after_when_database_is_down() -> None:
    settings = Settings(_env_file=None, database_url=UNREACHABLE, database_pool_timeout=2)
    async with api_client(settings) as client:
        response = await client.get("/api/v1/public/plans")
        health = await client.get("/api/v1/health")

    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert body["error"]["request_id"] == response.headers["x-request-id"]
    assert 1 <= int(response.headers["retry-after"]) <= 30
    for leak in ("127.0.0.1", "secret-pass", "ConnectionRefused", "asyncpg"):
        assert leak not in response.text
    # Liveness no depende de la base: el proceso no debe reiniciarse por esto.
    assert health.status_code == 200


def _raise_inside_asyncpg() -> ConnectionRefusedError:
    namespace: dict[str, object] = {"__name__": "asyncpg.connect_utils"}
    exec(  # noqa: S102 - simula una trama originada en asyncpg
        "def connect():\n    raise ConnectionRefusedError(61, 'refused')\n", namespace
    )
    try:
        namespace["connect"]()  # type: ignore[operator]
    except ConnectionRefusedError as exc:
        return exc
    raise AssertionError("no se lanzó")


def test_classifier_is_specific_to_database_connectivity() -> None:
    assert is_database_unavailable(sqlalchemy.exc.TimeoutError("pool agotado"))
    invalidated = sqlalchemy.exc.DBAPIError("SELECT 1", {}, Exception("x"))
    invalidated.connection_invalidated = True
    assert is_database_unavailable(invalidated)
    assert is_database_unavailable(_raise_inside_asyncpg())

    try:
        raise ConnectionRefusedError(61, "clamd refused")
    except ConnectionRefusedError as other_service:
        assert not is_database_unavailable(other_service)
    assert not is_database_unavailable(ValueError("bug"))
    assert not is_database_unavailable(sqlalchemy.exc.IntegrityError("x", {}, Exception("y")))
