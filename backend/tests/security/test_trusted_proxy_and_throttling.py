"""PROD-15 / D64: IP cliente tras el proxy de confianza y throttling global por IP."""

from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

import httpx
import pytest
from fastapi import FastAPI, Request
from pydantic import ValidationError

from app.api.rate_limit import FixedWindowRateLimiter, GlobalRateLimitMiddleware
from app.core.config import Settings
from app.main import create_app

CADDY = "172.30.0.5"
PRODUCTION = {
    "_env_file": None,
    "environment": "production",
    "database_url": "postgresql://safe_app:x@db:5432/safe",
    "cors_origins": ["https://app.safe.ec"],
    "mfa_encryption_key": "test-only-key-that-is-at-least-32-characters-long",
    "upload_storage_backend": "s3",
    "upload_s3_bucket": "safe-private-test",
    "clamd_host": "clamav-test.internal",
    "payment_provider": "NONE",
    "email_backend": "smtp",
    "smtp_host": "smtp.example.org",
    "email_from": "no-reply@example.org",
}


@asynccontextmanager
async def client_from(
    peer: str,
    settings: Settings,
    *,
    rate_limit_clock: Callable[[], float] | None = None,
) -> AsyncIterator[httpx.AsyncClient]:
    app = create_app(settings)
    if rate_limit_clock is not None:
        limiter = next(
            middleware
            for middleware in app.user_middleware
            if middleware.cls is GlobalRateLimitMiddleware
        )
        limiter.kwargs["clock"] = rate_limit_clock

    def add_probe(target: FastAPI) -> None:
        @target.get("/api/v1/_probe/ip")
        async def probe(request: Request) -> dict[str, str | None]:
            return {"ip": request.client.host if request.client else None}

    add_probe(app)
    transport = httpx.ASGITransport(app=app, client=(peer, 40000))
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client


def _local(**overrides: object) -> Settings:
    return Settings(_env_file=None, **overrides)  # type: ignore[arg-type]


async def _ip(client: httpx.AsyncClient, forwarded: str | None = None) -> str:
    headers = {"X-Forwarded-For": forwarded} if forwarded is not None else {}
    response = await client.get("/api/v1/_probe/ip", headers=headers)
    assert response.status_code == 200, response.text
    return str(response.json()["ip"])


@pytest.mark.asyncio
async def test_forwarded_header_is_ignored_without_trusted_proxies() -> None:
    async with client_from("203.0.113.9", _local()) as client:
        assert await _ip(client, "198.51.100.1") == "203.0.113.9"


@pytest.mark.asyncio
async def test_forwarded_header_is_ignored_from_an_untrusted_peer() -> None:
    settings = _local(trusted_proxies="172.30.0.0/24")
    async with client_from("203.0.113.9", settings) as client:
        assert await _ip(client, "198.51.100.1") == "203.0.113.9"


@pytest.mark.asyncio
async def test_trusted_proxy_uses_the_rightmost_untrusted_address() -> None:
    settings = _local(trusted_proxies="172.30.0.0/24")
    async with client_from(CADDY, settings) as client:
        # Caddy añade la IP real al final; lo que el cliente inventó queda a la izquierda.
        assert await _ip(client, "198.51.100.1, 203.0.113.50") == "203.0.113.50"
        assert await _ip(client, "203.0.113.50, 172.30.0.6") == "203.0.113.50"
        assert await _ip(client, " 2001:db8::7 ") == "2001:db8::7"
        # Cabecera inválida o ausente: se usa el par directo, nunca un valor arbitrario.
        assert await _ip(client, "not-an-ip") == CADDY
        assert await _ip(client) == CADDY
        assert await _ip(client, "172.30.0.7") == CADDY


@pytest.mark.asyncio
async def test_global_limit_returns_429_and_cannot_be_evaded_by_spoofing() -> None:
    settings = _local(global_rate_limit_per_minute=3)
    async with client_from("203.0.113.9", settings, rate_limit_clock=lambda: 1_000.0) as client:
        statuses = []
        for index in range(4):
            response = await client.get(
                "/api/v1/_probe/ip", headers={"X-Forwarded-For": f"198.51.100.{index}"}
            )
            statuses.append(response.status_code)
        assert statuses == [200, 200, 200, 429]
        assert response.json()["error"]["code"] == "RATE_LIMITED"
        assert response.json()["error"]["request_id"]
        assert 1 <= int(response.headers["retry-after"]) <= 60
        assert response.headers["x-content-type-options"] == "nosniff"
        health = await client.get("/api/v1/health")
        assert health.status_code == 200


@pytest.mark.asyncio
async def test_clients_behind_the_trusted_proxy_have_separate_buckets() -> None:
    settings = _local(trusted_proxies="172.30.0.0/24", global_rate_limit_per_minute=2)
    async with client_from(CADDY, settings) as client:
        first = [
            await client.get("/api/v1/_probe/ip", headers={"X-Forwarded-For": "203.0.113.1"})
            for _ in range(3)
        ]
        second = await client.get("/api/v1/_probe/ip", headers={"X-Forwarded-For": "203.0.113.2"})
    assert [r.status_code for r in first] == [200, 200, 429]
    assert second.status_code == 200


def test_limiter_window_resets_and_memory_is_bounded() -> None:
    now = [1_000.0]
    limiter = FixedWindowRateLimiter(limit=2, window_seconds=60, max_keys=3, clock=lambda: now[0])
    assert limiter.hit("a").allowed and limiter.hit("a").allowed
    blocked = limiter.hit("a")
    assert not blocked.allowed and 1 <= blocked.retry_after <= 60
    now[0] += 60
    assert limiter.hit("a").allowed
    for key in ("b", "c", "d", "e"):
        limiter.hit(key)
    assert len(limiter) <= 3


def test_deployment_defaults_and_validation() -> None:
    assert _local().effective_rate_limit_per_minute == 0
    production = Settings(**PRODUCTION)  # type: ignore[arg-type]
    assert production.effective_rate_limit_per_minute == 600
    tuned = Settings(**PRODUCTION, global_rate_limit_per_minute=120)  # type: ignore[arg-type]
    assert tuned.effective_rate_limit_per_minute == 120
    with pytest.raises(ValidationError, match="global_rate_limit"):
        Settings(**PRODUCTION, global_rate_limit_per_minute=0)  # type: ignore[arg-type]
    with pytest.raises(ValidationError):
        _local(trusted_proxies="not-a-network")
    with pytest.raises(ValidationError, match="SAFE_TRUSTED_PROXIES"):
        _local(trusted_proxies="0.0.0.0/0")
    parsed = _local(trusted_proxies="172.30.0.0/24, 10.0.0.1")
    assert [str(n) for n in parsed.trusted_proxies] == ["172.30.0.0/24", "10.0.0.1/32"]
