"""Fixtures compartidas de la suite backend.

Las pruebas que necesitan PostgreSQL usan exclusivamente la base desechable
apuntada por `SAFE_TEST_DATABASE_URL`. Nunca se toca la base de desarrollo ni
la base heredada `safe_db`.
"""

import os
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from sqlalchemy import Connection, create_engine, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings, to_async_url, to_sync_url
from app.main import create_app
from tests.disposable import require_disposable_connection, require_disposable_url

# Las pruebas nunca envían correo real aunque el proceso herede SMTP del entorno.
for _variable in (
    "SAFE_EMAIL_BACKEND",
    "SAFE_SMTP_HOST",
    "SAFE_SMTP_USERNAME",
    "SAFE_SMTP_PASSWORD",
):
    os.environ.pop(_variable, None)

BACKEND_ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session")
def settings() -> Settings:
    return Settings()


@pytest.fixture(scope="session")
def test_database_url(settings: Settings) -> str:
    if settings.test_database_url is None:
        pytest.skip("SAFE_TEST_DATABASE_URL no está configurada: sin base desechable")
    require_disposable_url(settings.test_database_url)
    return settings.test_database_url


def alembic_config(url: str, *, allow_data_loss: bool = True) -> Config:
    """Alembic siempre corre sincrónico, con la forma psycopg de la URL.

    La base de pruebas acumula filas de toda la sesión; los downgrades de prueba aceptan
    perderlas salvo cuando la prueba verifica justamente esa guarda.
    """
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.attributes["allow_data_loss"] = allow_data_loss
    config.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    config.set_main_option("sqlalchemy.url", to_sync_url(url))
    return config


def reset_public_schema(url: str) -> None:
    """Deja la base desechable vacía, sin extensiones ni tipos residuales."""
    require_disposable_url(url)
    engine = create_engine(to_sync_url(url), isolation_level="AUTOCOMMIT")
    try:
        with engine.connect() as connection:
            require_disposable_connection(connection)
            connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
            connection.execute(text("CREATE SCHEMA public"))
    finally:
        engine.dispose()


@pytest.fixture(scope="session")
def migrated_database(test_database_url: str) -> Iterator[str]:
    """Base desechable con `alembic upgrade head` aplicado desde cero."""
    reset_public_schema(test_database_url)
    command.upgrade(alembic_config(test_database_url), "head")
    yield test_database_url


@pytest.fixture
def sync_connection(migrated_database: str) -> Iterator[Connection]:
    engine = create_engine(to_sync_url(migrated_database))
    try:
        with engine.connect() as connection:
            yield connection
    finally:
        engine.dispose()


@pytest_asyncio.fixture
async def db_session(migrated_database: str) -> AsyncIterator[AsyncSession]:
    engine = create_async_engine(to_async_url(migrated_database))
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with factory() as session:
            yield session
    finally:
        await engine.dispose()


@asynccontextmanager
async def api_client(
    app_settings: Settings,
    configure: Callable[[FastAPI], None] | None = None,
) -> AsyncIterator[httpx.AsyncClient]:
    """Cliente ASGI sobre una app construida con settings explícitas.

    `configure` permite montar rutas que solo existen para un test, de modo que
    la aplicación real no tenga que exponer endpoints de prueba.

    `httpx.ASGITransport` no ejecuta el lifespan, así que el engine se libera
    aquí para no dejar pools colgando entre tests.
    """
    app = create_app(app_settings)
    if configure is not None:
        configure(app)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        try:
            yield client
        finally:
            engine = app.state.db_engine
            if engine is not None:
                await engine.dispose()
