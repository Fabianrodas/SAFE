"""Punto de entrada de la aplicación FastAPI."""

from fastapi import FastAPI

from app.api.v1.health import router as health_router
from app.core.config import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    """Construye la app. Recibir `settings` permite probar entornos distintos."""
    settings = settings or get_settings()

    app = FastAPI(
        title=settings.project_name,
        version=settings.version,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url="/redoc" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )
    app.state.settings = settings
    app.dependency_overrides[get_settings] = lambda: settings
    app.include_router(health_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
