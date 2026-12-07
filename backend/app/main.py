"""Punto de entrada de la aplicación FastAPI."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.metrics import register_metrics
from app.api.middleware import (
    RequestBodyLimitMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.api.rate_limit import GlobalRateLimitMiddleware, TrustedProxyMiddleware
from app.api.v1.account import router as account_router
from app.api.v1.admin import router as admin_router
from app.api.v1.auth import router as auth_router
from app.api.v1.cash_flow import router as cash_flow_router
from app.api.v1.catalogs import router as catalogs_router
from app.api.v1.collaborators import router as collaborators_router
from app.api.v1.companies import router as companies_router
from app.api.v1.contact import router as contact_router
from app.api.v1.dev_email import router as dev_email_router
from app.api.v1.exports import router as exports_router
from app.api.v1.financial_drafts import router as financial_drafts_router
from app.api.v1.financial_schema import router as financial_schema_router
from app.api.v1.health import router as health_router
from app.api.v1.legal import router as legal_router
from app.api.v1.marketplace import router as marketplace_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.payment_methods import router as payment_methods_router
from app.api.v1.payments import router as payments_router
from app.api.v1.plans import router as plans_router
from app.api.v1.professional_applications import router as professional_applications_router
from app.api.v1.security import router as security_router
from app.api.v1.simulation_scenarios import router as simulation_scenarios_router
from app.api.v1.simulations import router as simulations_router
from app.api.v1.subscriptions import router as subscriptions_router
from app.api.v1.tour import router as tour_router
from app.api.v1.tutorials import router as tutorials_router
from app.core.config import Settings, get_settings
from app.core.csrf import CSRF_HEADER
from app.core.errors import register_error_handlers
from app.core.events import EventDispatcher
from app.core.logging import configure_logging
from app.core.telemetry import Telemetry
from app.db.session import create_db_engine, create_session_factory
from app.modules.billing.payment_gateway import MockPaymentGateway
from app.modules.identity.email import build_email_adapter
from app.modules.identity.login_throttle import LoginThrottle
from app.modules.marketplace.lifecycle import marketplace_expiration_worker
from app.modules.professional_applications.files import ClamAVScanner, build_object_storage
from app.modules.professional_applications.service import MAX_REQUEST_BYTES


def create_app(settings: Settings | None = None) -> FastAPI:
    """Construye la app. Recibir `settings` permite probar entornos distintos."""
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    telemetry = Telemetry(settings)

    # El engine se crea sin abrir conexiones, así que puede construirse aquí y
    # quedar disponible para clientes ASGI de test que no ejecutan el lifespan.
    engine = create_db_engine(settings) if settings.database_url is not None else None

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        expiration_task = None
        if engine is not None:
            expiration_task = asyncio.create_task(
                marketplace_expiration_worker(app.state.session_factory, settings.environment)
            )
        try:
            yield
        finally:
            if expiration_task is not None:
                expiration_task.cancel()
                with suppress(asyncio.CancelledError):
                    await expiration_task
            await asyncio.to_thread(telemetry.shutdown)
            if engine is not None:
                await engine.dispose()

    app = FastAPI(
        title=settings.project_name,
        version=settings.version,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url="/redoc" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
        lifespan=lifespan,
    )
    app.add_middleware(
        RequestBodyLimitMiddleware,
        path=f"{settings.api_v1_prefix}/professional-applications",
        max_bytes=MAX_REQUEST_BYTES,
    )
    # D64: dentro de los headers de seguridad y del request id, para que un 429
    # también los lleve; fuera de las rutas, para frenar antes de tocar la DB.
    app.add_middleware(
        GlobalRateLimitMiddleware,
        api_prefix=settings.api_v1_prefix,
        limit_per_minute=settings.effective_rate_limit_per_minute,
        exempt_prefixes=(f"{settings.api_v1_prefix}/health", "/metrics"),
    )
    # El orden importa: el último añadido es el más externo. CORS debe envolver
    # todo para responder también los preflight y los errores.
    app.add_middleware(
        SecurityHeadersMiddleware,
        api_prefix=settings.api_v1_prefix,
        hsts_enabled=settings.hsts_enabled,
        hsts_max_age_seconds=settings.hsts_max_age_seconds,
    )
    app.add_middleware(
        RequestContextMiddleware, telemetry=telemetry, api_prefix=settings.api_v1_prefix
    )
    # Antes que todo lo demás: logs, auditoría y límites ven la IP real.
    app.add_middleware(TrustedProxyMiddleware, trusted_proxies=settings.trusted_proxies)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "Accept",
            CSRF_HEADER,
            "Idempotency-Key",
            "X-Request-ID",
            "X-SAFE-Mock-Signature",
        ],
        expose_headers=["X-Request-ID"],
        max_age=600,
    )
    register_error_handlers(app)
    app.state.settings = settings
    app.state.telemetry = telemetry
    register_metrics(app, settings, telemetry)
    app.state.email_adapter = build_email_adapter(settings)
    app.state.payment_gateway = (
        MockPaymentGateway() if settings.payment_provider == "SAFE_MOCK" else None
    )
    app.state.professional_application_storage = build_object_storage(settings)
    app.state.professional_application_scanner = ClamAVScanner(
        settings.clamd_host,
        port=settings.clamd_port,
        timeout_seconds=settings.clamd_timeout_seconds,
    )
    app.state.db_engine = engine
    app.state.login_throttle = LoginThrottle(
        max_failures_per_account=settings.login_max_failures_per_account,
        max_failures_per_ip=settings.login_max_failures_per_ip,
        window_seconds=settings.login_failure_window_seconds,
    )
    # Punto único de suscripción de eventos de dominio; los módulos registran
    # sus handlers aquí a medida que existan.
    app.state.event_dispatcher = EventDispatcher()
    app.state.session_factory = create_session_factory(engine) if engine is not None else None
    app.dependency_overrides[get_settings] = lambda: settings
    app.include_router(health_router, prefix=settings.api_v1_prefix)
    app.include_router(financial_schema_router, prefix=settings.api_v1_prefix)
    app.include_router(financial_drafts_router, prefix=settings.api_v1_prefix)
    app.include_router(auth_router, prefix=settings.api_v1_prefix)
    app.include_router(account_router, prefix=settings.api_v1_prefix)
    app.include_router(admin_router, prefix=settings.api_v1_prefix)
    app.include_router(catalogs_router, prefix=settings.api_v1_prefix)
    app.include_router(companies_router, prefix=settings.api_v1_prefix)
    app.include_router(cash_flow_router, prefix=settings.api_v1_prefix)
    app.include_router(contact_router, prefix=settings.api_v1_prefix)
    app.include_router(collaborators_router, prefix=settings.api_v1_prefix)
    app.include_router(exports_router, prefix=settings.api_v1_prefix)
    app.include_router(notifications_router, prefix=settings.api_v1_prefix)
    app.include_router(tour_router, prefix=settings.api_v1_prefix)
    app.include_router(tutorials_router, prefix=settings.api_v1_prefix)
    app.include_router(legal_router, prefix=settings.api_v1_prefix)
    app.include_router(marketplace_router, prefix=settings.api_v1_prefix)
    app.include_router(professional_applications_router, prefix=settings.api_v1_prefix)
    app.include_router(plans_router, prefix=settings.api_v1_prefix)
    # Sin proveedor de correo, el enlace de verificación se lee del buzón local (solo `local`).
    if settings.environment == "local" and settings.effective_email_backend in (None, "sink"):
        app.include_router(dev_email_router, prefix=settings.api_v1_prefix)
    if settings.payment_provider == "SAFE_MOCK" and settings.environment in ("local", "test"):
        app.include_router(payment_methods_router, prefix=settings.api_v1_prefix)
    app.include_router(payments_router, prefix=settings.api_v1_prefix)
    app.include_router(subscriptions_router, prefix=settings.api_v1_prefix)
    app.include_router(security_router, prefix=settings.api_v1_prefix)
    app.include_router(simulation_scenarios_router, prefix=settings.api_v1_prefix)
    app.include_router(simulations_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
