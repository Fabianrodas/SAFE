"""Healthcheck y readiness: las únicas superficies públicas de la foundation.

`/health` es liveness y no toca PostgreSQL. `/health/ready` sí: sirve para
saber si el proceso puede atender tráfico real.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Environment, Settings, get_settings
from app.core.errors import ServiceUnavailableError

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]
    environment: Environment
    version: str


class ReadinessResponse(BaseModel):
    status: Literal["ready"]
    database: Literal["ok"]


@router.get("/health", response_model=HealthResponse, summary="Estado del servicio")
def read_health(settings: Annotated[Settings, Depends(get_settings)]) -> HealthResponse:
    return HealthResponse(
        status="ok",
        environment=settings.environment,
        version=settings.version,
    )


@router.get(
    "/health/ready",
    response_model=ReadinessResponse,
    summary="Readiness incluyendo PostgreSQL",
)
async def read_readiness(request: Request) -> ReadinessResponse:
    factory: async_sessionmaker[AsyncSession] | None = request.app.state.session_factory
    if factory is None:
        raise ServiceUnavailableError(
            "DATABASE_NOT_CONFIGURED", "El servicio no tiene base de datos configurada."
        )

    try:
        async with factory() as session:
            await session.execute(text("SELECT 1"))
    except Exception as exc:
        # Amplio a propósito: el driver puede escapar excepciones propias
        # (asyncpg.ConnectionDoesNotExistError) que SQLAlchemy no envuelve, y un
        # readiness nunca debe responder 500 con la traza del driver. El detalle
        # puede incluir host/usuario, así que no se propaga al cliente.
        raise ServiceUnavailableError(
            "DATABASE_UNAVAILABLE", "No pudimos contactar la base de datos."
        ) from exc

    return ReadinessResponse(status="ready", database="ok")
