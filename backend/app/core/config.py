"""Configuración tipada del backend SAFE.

Todo valor de entorno usa el prefijo `SAFE_` para no colisionar con variables
de otras herramientas del repositorio. El `.env` se resuelve contra la raíz de
`backend/` para que la configuración no dependa del directorio de trabajo.

La URL de PostgreSQL se guarda **sin driver** (`postgresql://...`) y de ahí se
derivan las dos formas que el proyecto necesita: `asyncpg` para la aplicación
y `psycopg` para Alembic y las herramientas sincrónicas. Así hay una sola
credencial en el entorno y ningún sitio donde las dos puedan desalinearse.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal, Self

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]

Environment = Literal["local", "test", "staging", "production"]

DB_URL_PREFIX = "postgresql://"
ASYNC_DB_DRIVER = "postgresql+asyncpg://"
SYNC_DB_DRIVER = "postgresql+psycopg://"


def to_async_url(url: str) -> str:
    """URL para la aplicación: asyncpg funciona en Linux y en Windows."""
    return ASYNC_DB_DRIVER + url.removeprefix(DB_URL_PREFIX)


def to_sync_url(url: str) -> str:
    """URL para Alembic y utilidades sincrónicas."""
    return SYNC_DB_DRIVER + url.removeprefix(DB_URL_PREFIX)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SAFE_",
        env_file=BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: Environment = "local"
    debug: bool = False
    project_name: str = "SAFE API"
    version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"

    database_url: str | None = None
    test_database_url: str | None = None
    database_pool_size: int = 5
    database_max_overflow: int = 5
    database_pool_timeout: int = 10
    database_echo: bool = False

    log_level: str = "INFO"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def docs_enabled(self) -> bool:
        """OpenAPI interactivo solo fuera de producción."""
        return not self.is_production

    @field_validator("database_url", "test_database_url")
    @classmethod
    def _require_driverless_url(cls, value: str | None) -> str | None:
        """El driver lo elige el código, no el entorno.

        Si el `.env` trae `postgresql+psycopg://` la app terminaría usando un
        driver sincrónico dentro del bucle de eventos, así que se rechaza.
        """
        if value is not None and not value.startswith(DB_URL_PREFIX):
            raise ValueError(
                f"la URL de base de datos debe empezar con {DB_URL_PREFIX} y no incluir driver"
            )
        return value

    @model_validator(mode="after")
    def _validate_deployment_invariants(self) -> Self:
        if self.is_production and self.debug:
            raise ValueError("SAFE_DEBUG no puede estar activo en producción")
        if self.environment in ("staging", "production") and self.database_url is None:
            raise ValueError(f"SAFE_DATABASE_URL es obligatoria en {self.environment}")
        return self

    def require_database_url(self) -> str:
        if self.database_url is None:
            raise RuntimeError("SAFE_DATABASE_URL no está configurada")
        return self.database_url

    def async_database_url(self) -> str:
        return to_async_url(self.require_database_url())

    def sync_database_url(self) -> str:
        return to_sync_url(self.require_database_url())


@lru_cache
def get_settings() -> Settings:
    return Settings()
