"""Operational telemetry is opt-in, bounded and free of request contents."""

import json
import logging
import uuid

import httpx
import pytest
from fastapi import FastAPI
from pydantic import ValidationError

from app.core.config import Settings
from app.core.logging import JsonFormatter
from app.main import create_app
from tests.conftest import api_client

SCRAPE_TOKEN = "local-scrape-" + "x" * 32


def enabled(**overrides: object) -> Settings:
    return Settings(_env_file=None, metrics_enabled=True, metrics_token=SCRAPE_TOKEN, **overrides)


def routes(app: FastAPI) -> None:
    @app.get("/api/v1/private/{item:path}")
    async def private(item: str) -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/v1/broken")
    async def broken() -> None:
        raise RuntimeError("sensitive-exception-payload")


async def test_metrics_disabled_by_default() -> None:
    async with api_client(Settings(_env_file=None)) as client:
        assert (await client.get("/metrics")).status_code == 404


async def test_scrape_requires_dedicated_bearer_secret_and_is_not_in_schema() -> None:
    async with api_client(enabled()) as client:
        for headers in ({}, {"Authorization": "Bearer wrong"}, {"Cookie": "safe_session=admin"}):
            response = await client.get("/metrics", headers=headers)
            assert response.status_code == 401
            assert "safe_http_requests_total" not in response.text
        response = await client.get("/metrics", headers={"Authorization": f"Bearer {SCRAPE_TOKEN}"})
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/plain")
        assert response.headers["cache-control"] == "no-store"
        assert "/metrics" not in (await client.get("/openapi.json")).json()["paths"]


async def test_metrics_group_templates_unknown_routes_and_methods_without_sensitive_values() -> (
    None
):
    async with api_client(enabled(), configure=routes) as client:
        for item in ("personal/account-one", "another/account-two"):
            await client.get(
                f"/api/v1/private/{item}?token=query-secret", headers={"Cookie": "private-cookie"}
            )
        for number in range(10):
            await client.request(f"ARBITRARY{number}", f"/missing/private-{number}")
        await client.get("/api/v1/broken")
        response = await client.get("/metrics", headers={"Authorization": f"Bearer {SCRAPE_TOKEN}"})
    text = response.text
    assert (
        'safe_http_requests_total{method="GET",route="/api/v1/private/{item}",status="200"} 2.0'
        in text
    )
    assert 'safe_http_requests_total{method="OTHER",route="unmatched",status="404"} 10.0' in text
    assert 'safe_http_requests_total{method="GET",route="/api/v1/broken",status="500"} 1.0' in text
    assert (
        'safe_http_request_duration_seconds_count{method="GET",'
        'route="/api/v1/private/{item}",status="200"} 2.0' in text
    )
    for value in (
        "account-one",
        "account-two",
        "query-secret",
        "private-cookie",
        "ARBITRARY",
        "private-0",
        "sensitive-exception-payload",
        "request_id",
        "trace_id",
    ):
        assert value not in text
    assert 'route="/metrics"' not in text


async def test_telemetry_registry_is_app_local() -> None:
    async with api_client(enabled()) as client:
        await client.get("/api/v1/health")
    async with api_client(enabled()) as fresh:
        text = (
            await fresh.get("/metrics", headers={"Authorization": f"Bearer {SCRAPE_TOKEN}"})
        ).text
    assert 'route="/api/v1/health"' not in text


async def test_access_logs_only_normalized_routes_even_for_catch_all_and_unknown_paths(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="app.http")
    async with api_client(enabled(), configure=routes) as client:
        await client.get("/api/v1/private/personal/account?token=query-secret")
        await client.get("/missing/personal-account")
    records = [r for r in caplog.records if r.name == "app.http"]
    assert records[-2].context["path"] == "/api/v1/private/{item}"
    assert records[-1].context["route"] == "unmatched"
    assert "personal" not in JsonFormatter().format(records[-2])
    assert "personal" not in JsonFormatter().format(records[-1])


@pytest.mark.parametrize(
    "values",
    [
        {"metrics_enabled": True},
        {"metrics_enabled": True, "metrics_token": "short"},
        {"tracing_enabled": True},
        {
            "tracing_enabled": True,
            "otlp_traces_endpoint": "https://u:p@collector/v1/traces",  # pragma: allowlist secret
        },
        {
            "tracing_enabled": True,
            "otlp_traces_endpoint": "https://collector/v1/traces?secret=token",
        },
        {"tracing_enabled": True, "otlp_traces_endpoint": "file:///tmp/traces"},
        {"tracing_sample_ratio": 1.1},
    ],
)
def test_unsafe_or_incomplete_configuration_fails_closed(values: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)


async def test_trace_export_is_opt_in_and_correlates_logs_without_payloads(
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

    from app.core import telemetry

    settings = enabled(
        tracing_enabled=True,
        otlp_traces_endpoint="http://127.0.0.1:4318/v1/traces",
        tracing_sample_ratio=1,
    )
    exporter = InMemorySpanExporter()
    # Replace only the network transport; real OTel spans/processors are exercised.
    monkeypatch.setattr(telemetry, "OTLPSpanExporter", lambda **kwargs: exporter)
    app = create_app(settings)
    routes(app)
    request_id = str(uuid.uuid4())
    caplog.set_level(logging.INFO, logger="app.http")
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.get(
                "/api/v1/private/customer/account?secret=query-secret",
                headers={
                    "X-Request-ID": request_id,
                    "Authorization": "Bearer payload-secret",
                    "traceparent": "00-1234567890abcdef1234567890abcdef-1234567890abcdef-01",
                    "baggage": "user=personal-data",
                },
            )
            await client.get("/api/v1/broken")
        assert app.state.telemetry.tracer_provider.force_flush()
        spans = exporter.get_finished_spans()
        assert len(spans) == 2
        span = spans[0]
        assert span.name == "GET /api/v1/private/{item}"
        assert span.context.trace_id == int("1234567890abcdef1234567890abcdef", 16)
        assert span.attributes == {
            "http.request.method": "GET",
            "http.route": "/api/v1/private/{item}",
            "http.response.status_code": 200,
            "request.id": request_id,
        }
        assert response.headers["x-request-id"] == request_id
        log = next(r for r in caplog.records if r.name == "app.http" and r.request_id == request_id)
        payload = json.loads(JsonFormatter().format(log))
        assert payload["trace_id"] == "1234567890abcdef1234567890abcdef"
        assert payload["span_id"] == format(span.context.span_id, "016x")
        assert spans[1].status.status_code.name == "ERROR"
        assert not spans[1].events
        assert "sensitive-exception-payload" not in str(spans[1].attributes)
    finally:
        app.state.telemetry.shutdown()


async def test_disabled_tracing_has_no_provider_and_no_trace_log_context(
    caplog: pytest.LogCaptureFixture,
) -> None:
    app = create_app(Settings(_env_file=None))
    assert app.state.telemetry.tracer_provider is None
    caplog.set_level(logging.INFO, logger="app.http")
    async with api_client(Settings(_env_file=None)) as client:
        await client.get(
            "/api/v1/health",
            headers={"traceparent": "00-1234567890abcdef1234567890abcdef-1234567890abcdef-01"},
        )
    record = next(r for r in reversed(caplog.records) if r.name == "app.http")
    assert "trace_id" not in json.loads(JsonFormatter().format(record))


@pytest.mark.parametrize("token", ["\x00" * 32, "é" * 32, "x" * 31 + "\n"])
def test_scrape_credentials_must_be_safe_http_header_values(token: str) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, metrics_enabled=True, metrics_token=token)


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://collector:bad/v1/traces",
        "http://collector/\nsecret",
        "http://collector:99999/v1/traces",
    ],
)
def test_otlp_endpoint_rejects_malformed_authority_and_controls(endpoint: str) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, tracing_enabled=True, otlp_traces_endpoint=endpoint)


def test_remote_trace_id_cannot_force_sampling(monkeypatch: pytest.MonkeyPatch) -> None:
    from opentelemetry.sdk.trace.sampling import Decision
    from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

    from app.core.telemetry import SafeRatioSampler

    sampler = SafeRatioSampler(0.1)
    remote_context = TraceContextTextMapPropagator().extract(
        {"traceparent": "00-00000000000000000000000000000001-0000000000000001-01"}
    )
    # The adversarial trace ID falls below TraceIdRatioBased's 10% threshold.
    # Sampling must instead depend on SAFE's local entropy, not traceparent.
    monkeypatch.setattr("app.core.telemetry.secrets.randbits", lambda _bits: (1 << 64) - 1)
    dropped = sampler.should_sample(
        remote_context,
        trace_id=1,
        name="GET /api/v1/health",
    )
    assert dropped.decision is Decision.DROP

    # The remote parent's sampled flag is also untrusted; local policy may sample
    # even when the caller marked its incoming trace as unsampled.
    unsampled_remote_context = TraceContextTextMapPropagator().extract(
        {"traceparent": "00-00000000000000000000000000000001-0000000000000001-00"}
    )
    monkeypatch.setattr("app.core.telemetry.secrets.randbits", lambda _bits: 0)
    sampled = sampler.should_sample(
        unsampled_remote_context,
        trace_id=1,
        name="GET /api/v1/health",
    )
    assert sampled.decision is Decision.RECORD_AND_SAMPLE


async def test_real_otlp_http_export_flushes_on_lifespan_shutdown() -> None:
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from queue import Queue

    from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest

    received: Queue[tuple[str, bytes]] = Queue()

    class Collector(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            received.put((self.path, self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(200)
            self.end_headers()

        def log_message(self, format: str, *args: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Collector)
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    app = create_app(
        enabled(
            tracing_enabled=True,
            tracing_sample_ratio=1,
            otlp_traces_endpoint=f"http://127.0.0.1:{server.server_port}/v1/traces",
        )
    )
    try:
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client,
        ):
            assert (await client.get("/api/v1/health?private=value")).status_code == 200
        path, body = received.get(timeout=3)
        assert path == "/v1/traces"
        exported = ExportTraceServiceRequest.FromString(body)
        span = exported.resource_spans[0].scope_spans[0].spans[0]
        assert span.name == "GET /api/v1/health"
        assert {a.key for a in span.attributes} == {
            "http.request.method",
            "http.route",
            "http.response.status_code",
            "request.id",
        }
        assert b"private" not in body and b"value" not in body
    finally:
        server.shutdown()
        server.server_close()
        worker.join(timeout=3)
