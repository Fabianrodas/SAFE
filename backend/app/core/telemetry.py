"""Optional, process-local operational telemetry with an explicit data allowlist."""

import secrets
from contextlib import AbstractContextManager, nullcontext
from typing import Any

from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.trace.sampling import Decision, Sampler, SamplingResult
from opentelemetry.trace import Span, SpanKind, StatusCode
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator
from prometheus_client import CollectorRegistry, Counter, Histogram, generate_latest

from app.core.config import Settings

HTTP_METHODS = frozenset(
    {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "TRACE", "CONNECT"}
)


def normalized_method(method: str) -> str:
    return method if method in HTTP_METHODS else "OTHER"


class SafeRatioSampler(Sampler):
    """Apply the configured rate without letting remote trace IDs choose it."""

    def __init__(self, ratio: float) -> None:
        self._threshold = int(ratio * (1 << 64))

    def should_sample(
        self,
        parent_context: Any,
        trace_id: int,
        name: str,
        kind: SpanKind | None = None,
        attributes: Any = None,
        links: Any = None,
        trace_state: Any = None,
    ) -> SamplingResult:
        parent = trace.get_current_span(parent_context).get_span_context()
        if parent.is_valid and not parent.is_remote:
            decision = Decision.RECORD_AND_SAMPLE if parent.trace_flags.sampled else Decision.DROP
        else:
            decision = (
                Decision.RECORD_AND_SAMPLE
                if secrets.randbits(64) < self._threshold
                else Decision.DROP
            )
        return SamplingResult(
            decision,
            attributes if decision is Decision.RECORD_AND_SAMPLE else None,
            parent.trace_state if parent.is_valid else None,
        )

    def get_description(self) -> str:
        return "SafeRatioSampler"


class Telemetry:
    def __init__(self, settings: Settings) -> None:
        self.metrics_enabled = settings.metrics_enabled
        self.registry = CollectorRegistry()
        self.requests = Counter(
            "safe_http_requests_total",
            "Completed HTTP requests.",
            ["method", "route", "status"],
            registry=self.registry,
        )
        self.duration = Histogram(
            "safe_http_request_duration_seconds",
            "HTTP request duration in seconds.",
            ["method", "route", "status"],
            registry=self.registry,
            buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10),
        )
        self.tracer_provider: TracerProvider | None = None
        if settings.tracing_enabled:
            self.tracer_provider = TracerProvider(
                resource=Resource(
                    {
                        "service.name": "safe-backend",
                        "deployment.environment.name": settings.environment,
                    }
                ),
                # Remote trace IDs and sampled flags cannot override local policy.
                sampler=SafeRatioSampler(settings.tracing_sample_ratio),
                shutdown_on_exit=False,
            )
            self.tracer_provider.add_span_processor(
                BatchSpanProcessor(
                    OTLPSpanExporter(endpoint=settings.otlp_traces_endpoint, timeout=3),
                    max_queue_size=2048,
                    max_export_batch_size=256,
                    schedule_delay_millis=5000,
                )
            )

    def request_span(
        self, method: str, traceparent: str | None
    ) -> AbstractContextManager[Span | None]:
        if self.tracer_provider is None:
            return nullcontext(None)
        # Extract only W3C traceparent. No baggage, tracestate, headers or URLs.
        context = TraceContextTextMapPropagator().extract({"traceparent": traceparent or ""})
        return self.tracer_provider.get_tracer("safe.http").start_as_current_span(
            method,
            context=context,
            kind=SpanKind.SERVER,
            record_exception=False,
            set_status_on_exception=False,
        )

    def complete(
        self,
        method: str,
        route: str,
        status: int,
        duration: float,
        request_id: str,
        span: Span | None,
    ) -> None:
        if self.metrics_enabled:
            labels = {"method": method, "route": route, "status": str(status)}
            self.requests.labels(**labels).inc()
            self.duration.labels(**labels).observe(duration)
        if span is not None:
            span.update_name(f"{method} {route}")
            span.set_attributes(
                {
                    "http.request.method": method,
                    "http.route": route,
                    "http.response.status_code": status,
                    "request.id": request_id,
                }
            )
            if status >= 500:
                span.set_status(StatusCode.ERROR)

    def render(self) -> bytes:
        return generate_latest(self.registry)

    def shutdown(self) -> None:
        if self.tracer_provider is not None:
            self.tracer_provider.shutdown()


def current_trace_fields() -> dict[str, Any]:
    context = trace.get_current_span().get_span_context()
    if not context.is_valid:
        return {}
    return {"trace_id": f"{context.trace_id:032x}", "span_id": f"{context.span_id:016x}"}
