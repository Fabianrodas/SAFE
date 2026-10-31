"""A dedicated machine credential protects the opt-in metrics scrape."""

import secrets

from fastapi import FastAPI, Request
from fastapi.responses import Response
from prometheus_client import CONTENT_TYPE_LATEST

from app.core.config import Settings
from app.core.errors import UnauthenticatedError
from app.core.telemetry import Telemetry


def register_metrics(app: FastAPI, settings: Settings, telemetry: Telemetry) -> None:
    if not settings.metrics_enabled:
        return
    # Settings validation requires a credential whenever scrape is enabled.
    token = settings.metrics_token.get_secret_value() if settings.metrics_token else ""
    expected = f"Bearer {token}".encode("ascii")

    @app.get("/metrics", include_in_schema=False)
    async def metrics(request: Request) -> Response:
        supplied = request.headers.get("authorization", "").encode("utf-8")
        if not secrets.compare_digest(supplied, expected):
            raise UnauthenticatedError("UNAUTHENTICATED", "Credencial de métricas requerida.")
        return Response(
            telemetry.render(),
            headers={
                "Content-Type": CONTENT_TYPE_LATEST,
                "Cache-Control": "no-store",
            },
        )
