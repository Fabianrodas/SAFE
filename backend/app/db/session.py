"""Motor y sesiones asíncronas de PostgreSQL.

Cada request obtiene su propia `AsyncSession`; una sesión nunca se comparte
entre tareas concurrentes. El commit es responsabilidad del caso de uso, no de
la dependencia: así un endpoint que falla a mitad no deja nada escrito.
"""

from collections.abc import AsyncIterator

from fastapi import Request
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings


def create_db_engine(settings: Settings) -> AsyncEngine:
    return create_async_engine(
        settings.async_database_url(),
        echo=settings.database_echo,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
        pool_timeout=settings.database_pool_timeout,
        pool_pre_ping=True,
    )


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False, autoflush=False)


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    """Dependencia FastAPI: sesión por request con rollback ante excepción."""
    factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state, "session_factory", None
    )
    if factory is None:
        raise RuntimeError("La aplicación se inició sin base de datos configurada")

    async with factory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
