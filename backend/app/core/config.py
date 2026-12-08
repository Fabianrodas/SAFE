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
from ipaddress import IPv4Network, IPv6Network, ip_network
from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# Valores de ejemplo publicados en el repositorio: nunca deben cifrar secretos reales.
_EXAMPLE_MFA_KEYS = frozenset({"GENERAR_CLAVE_ALEATORIA_DE_32_CARACTERES_O_MAS"})
BACKEND_ROOT = Path(__file__).resolve().parents[2]

Environment = Literal["local", "test", "staging", "production"]
UploadStorageBackend = Literal["local", "s3"]
PaymentProvider = Literal["SAFE_MOCK", "NONE"]
EmailBackend = Literal["sink", "smtp"]
SmtpSecurity = Literal["starttls", "ssl", "none"]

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

    email_verification_ttl_minutes: int = Field(default=30, ge=5, le=1440)
    password_reset_ttl_minutes: int = Field(default=30, ge=5, le=1440)
    collaborator_activation_ttl_minutes: int = Field(default=1440, ge=5, le=1440)
    mfa_encryption_key: SecretStr | None = None
    frontend_base_url: str = "http://localhost:5173"
    email_sink_dir: Path = BACKEND_ROOT / ".email-sink"
    # PRV-03: las rutas /dev/correos/* entregan enlaces activos; solo con esta bandera en local.
    dev_mailbox_enabled: bool = False

    payment_provider: PaymentProvider = "SAFE_MOCK"

    # D07: correo. `sink` escribe archivos (solo local/test); `smtp` envía por cualquier
    # proveedor SMTP. Sin valor: sink en local/test y obligatorio `smtp` en despliegues.
    email_backend: EmailBackend | None = None
    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_security: SmtpSecurity = "starttls"
    smtp_timeout_seconds: float = Field(default=10, gt=0, le=60)
    email_from: str | None = None

    @property
    def effective_email_backend(self) -> EmailBackend | None:
        if self.email_backend is not None:
            return self.email_backend
        return "sink" if self.environment in ("local", "test") else None

    upload_storage_backend: UploadStorageBackend = "local"
    upload_storage_dir: Path = BACKEND_ROOT / ".private-uploads"
    upload_s3_bucket: str | None = None
    upload_s3_region: str = "us-east-1"
    upload_s3_endpoint_url: str | None = None
    clamd_host: str | None = None
    clamd_port: int = Field(default=3310, ge=1, le=65535)
    clamd_timeout_seconds: float = Field(default=5.0, gt=0, le=30)

    log_level: str = "INFO"
    metrics_enabled: bool = False
    metrics_token: SecretStr | None = None
    tracing_enabled: bool = False
    otlp_traces_endpoint: str | None = None
    tracing_sample_ratio: float = Field(default=0.1, ge=0, le=1)

    @model_validator(mode="after")
    def _validate_telemetry(self) -> Self:
        if self.metrics_enabled:
            token = self.metrics_token.get_secret_value() if self.metrics_token else ""
            if (
                len(token) < 32
                or not token.isascii()
                or not token.isprintable()
                or any(c.isspace() for c in token)
            ):
                raise ValueError(
                    "SAFE_METRICS_TOKEN requires at least 32 ASCII non-space characters"
                )
        if self.tracing_enabled and not self.otlp_traces_endpoint:
            raise ValueError("SAFE_OTLP_TRACES_ENDPOINT is required when tracing is enabled")
        if self.otlp_traces_endpoint:
            if any(c.isspace() or not c.isprintable() for c in self.otlp_traces_endpoint):
                raise ValueError("OTLP endpoint cannot contain spaces or control characters")
            endpoint = urlsplit(self.otlp_traces_endpoint)
            # Accessing .port validates numeric syntax and the TCP port range.
            if endpoint.port is not None and endpoint.port == 0:
                raise ValueError("OTLP endpoint requires a nonzero port")
            if (
                endpoint.scheme not in ("http", "https")
                or not endpoint.hostname
                or endpoint.username is not None
                or endpoint.password is not None
                or endpoint.query
                or endpoint.fragment
            ):
                raise ValueError(
                    "OTLP endpoint must be HTTP(S) without credentials, query or fragment"
                )
            if self.environment in ("staging", "production") and endpoint.scheme != "https":
                raise ValueError("OTLP endpoint requires HTTPS in staging/production")
        return self

    # Orígenes del navegador autorizados. En local son los de `vite dev`.
    # `NoDecode` evita que pydantic-settings exija JSON en la variable de
    # entorno: en un `.env` se escribe `a,b`, no `["a","b"]`.
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # D64: redes de los proxies de confianza (Caddy en la red Compose). Vacío =
    # no se confía en `X-Forwarded-For`. Formato `.env`: `172.30.0.0/24,10.0.0.1`.
    trusted_proxies: Annotated[list[IPv4Network | IPv6Network], NoDecode] = []
    # Solicitudes por minuto e IP en la API. `None` = 0 (apagado) en local/test y
    # 600 en staging/production; en despliegues no puede ser 0.
    global_rate_limit_per_minute: int | None = Field(default=None, ge=0, le=100_000)

    @field_validator("trusted_proxies", mode="before")
    @classmethod
    def _split_trusted_proxies(cls, value: object) -> object:
        if isinstance(value, str):
            value = [item.strip() for item in value.split(",") if item.strip()]
        if isinstance(value, list):
            return [ip_network(str(item), strict=False) for item in value]
        return value

    @field_validator("trusted_proxies")
    @classmethod
    def _forbid_trusting_everyone(
        cls, value: list[IPv4Network | IPv6Network]
    ) -> list[IPv4Network | IPv6Network]:
        if any(network.prefixlen == 0 for network in value):
            raise ValueError("SAFE_TRUSTED_PROXIES no puede confiar en todas las direcciones")
        return value

    @property
    def effective_rate_limit_per_minute(self) -> int:
        if self.global_rate_limit_per_minute is not None:
            return self.global_rate_limit_per_minute
        return 600 if self.environment in ("staging", "production") else 0

    # PROD-18: freno a la fuerza bruta del login (fallos dentro de la ventana).
    login_max_failures_per_account: int = Field(default=10, ge=1, le=1000)
    login_max_failures_per_ip: int = Field(default=50, ge=1, le=100_000)
    login_failure_window_seconds: int = Field(default=900, ge=60, le=86_400)

    session_cookie_name: str = "safe_session"
    csrf_cookie_name: str = "safe_csrf"
    session_max_age_hours: int = Field(default=12, ge=1, le=24)
    remember_session_days: int = Field(default=14, ge=1, le=30)
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    # `None` significa "decide por entorno": inseguro solo en local, sobre http.
    cookie_secure_override: bool | None = None
    hsts_max_age_seconds: int = 31_536_000

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def docs_enabled(self) -> bool:
        """OpenAPI interactivo solo fuera de producción."""
        return not self.is_production

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        """Acepta `a,b` además de JSON: es lo que se escribe en un `.env`."""
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("cors_origins")
    @classmethod
    def _forbid_wildcard_origin(cls, value: list[str]) -> list[str]:
        """Con credenciales, un comodín deja a cualquier sitio leer datos del usuario."""
        if "*" in value:
            raise ValueError("SAFE_CORS_ORIGINS no admite el comodín '*' con credenciales")
        return value

    @field_validator(
        "upload_s3_endpoint_url",
        "otlp_traces_endpoint",
        "clamd_host",
        "smtp_host",
        "smtp_username",
        "email_from",
        mode="before",
    )
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        """Compose y los `.env` escriben `VAR=` para "sin valor"; eso no es un endpoint."""
        if isinstance(value, str) and not value.strip():
            return None
        return value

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

    @property
    def cookie_secure(self) -> bool:
        if self.cookie_secure_override is not None:
            return self.cookie_secure_override
        return self.environment != "local"

    @property
    def hsts_enabled(self) -> bool:
        return self.environment != "local"

    @model_validator(mode="after")
    def _validate_deployment_invariants(self) -> Self:
        if self.is_production and self.debug:
            raise ValueError("SAFE_DEBUG no puede estar activo en producción")
        if self.environment in ("staging", "production") and self.payment_provider != "NONE":
            raise ValueError("Los cobros están deshabilitados en staging/production; use NONE")
        if self.dev_mailbox_enabled and self.environment != "local":
            raise ValueError("SAFE_DEV_MAILBOX_ENABLED solo está permitido en local")
        if self.payment_provider == "SAFE_MOCK" and self.environment not in ("local", "test"):
            raise ValueError("SAFE_MOCK solo está permitido en local/test; use NONE en despliegues")
        if self.effective_email_backend == "smtp":
            if not self.smtp_host:
                raise ValueError("SAFE_SMTP_HOST es obligatorio con SAFE_EMAIL_BACKEND=smtp")
            if not self.email_from:
                raise ValueError("SAFE_EMAIL_FROM es obligatorio con SAFE_EMAIL_BACKEND=smtp")
        if self.environment in ("staging", "production"):
            if self.effective_email_backend != "smtp":
                raise ValueError(
                    f"SAFE_EMAIL_BACKEND=smtp es obligatorio en {self.environment}: sin correo "
                    "nadie puede verificar su cuenta"
                )
            if self.smtp_security == "none":
                raise ValueError("smtp_security=none solo se permite en local/test")
            if self.effective_rate_limit_per_minute == 0:
                raise ValueError(
                    "SAFE_GLOBAL_RATE_LIMIT_PER_MINUTE (global_rate_limit) debe ser mayor que 0 "
                    f"en {self.environment}"
                )
            if self.database_url is None:
                raise ValueError(f"SAFE_DATABASE_URL es obligatoria en {self.environment}")
            if not self.cors_origins:
                raise ValueError(f"SAFE_CORS_ORIGINS es obligatoria en {self.environment}")
            insecure = [o for o in self.cors_origins if not o.startswith("https://")]
            if insecure:
                raise ValueError(f"los orígenes de {self.environment} deben usar https: {insecure}")
            if self.upload_storage_backend != "s3" or not self.upload_s3_bucket:
                raise ValueError(
                    "SAFE_UPLOAD_STORAGE_BACKEND=s3 and SAFE_UPLOAD_S3_BUCKET are required in "
                    f"{self.environment}"
                )
            if not self.clamd_host:
                raise ValueError(f"SAFE_CLAMD_HOST es obligatorio en {self.environment}")
            if self.upload_s3_endpoint_url and not self.upload_s3_endpoint_url.startswith(
                "https://"
            ):
                raise ValueError("SAFE_UPLOAD_S3_ENDPOINT_URL debe usar HTTPS fuera de local/test")
        if (
            self.mfa_encryption_key is not None
            and self.mfa_encryption_key.get_secret_value() in _EXAMPLE_MFA_KEYS
        ):
            raise ValueError(
                "SAFE_MFA_ENCRYPTION_KEY tiene el valor de ejemplo: genera una clave aleatoria"
            )
        if self.environment in ("staging", "production") and (
            self.mfa_encryption_key is None or len(self.mfa_encryption_key.get_secret_value()) < 32
        ):
            raise ValueError(
                "SAFE_MFA_ENCRYPTION_KEY es obligatoria y debe tener al menos 32 caracteres"
            )
        if self.cookie_samesite == "none" and not self.cookie_secure:
            raise ValueError("SameSite=None exige cookies Secure")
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
