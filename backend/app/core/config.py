"""Configuración tipada del backend SAFE.

Todo valor de entorno usa el prefijo `SAFE_` para no colisionar con variables
de otras herramientas del repositorio.
"""

from functools import lru_cache
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["local", "test", "staging", "production"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SAFE_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: Environment = "local"
    debug: bool = False
    project_name: str = "SAFE API"
    version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def docs_enabled(self) -> bool:
        """OpenAPI interactivo solo fuera de producción."""
        return not self.is_production

    @model_validator(mode="after")
    def _forbid_debug_in_production(self) -> Self:
        if self.is_production and self.debug:
            raise ValueError("SAFE_DEBUG no puede estar activo en producción")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
