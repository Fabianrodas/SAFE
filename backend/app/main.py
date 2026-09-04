"""Punto de entrada de la aplicación FastAPI."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.middleware import RequestContextMiddleware
from app.api.v1.health import router as health_router
from app.core.config import Settings, get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.db.session import create_db_engine, create_session_factory


def create_app(settings: Settings | None = None) -> FastAPI:
    """Construye la app. Recibir `settings` permite probar entornos distintos."""
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    # El engine se crea sin abrir conexiones, así que puede construirse aquí y
    # quedar disponible para clientes ASGI de test que no ejecutan el lifespan.
    engine = create_db_engine(settings) if settings.database_url is not None else None

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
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
    app.add_middleware(RequestContextMiddleware)
    register_error_handlers(app)
    app.state.settings = settings
    app.state.db_engine = engine
    app.state.session_factory = create_session_factory(engine) if engine is not None else None
    app.dependency_overrides[get_settings] = lambda: settings
    app.include_router(health_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
