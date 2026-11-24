"""Limpia una cuenta sintética E2E solo en safe_dev/local o safe_test/test."""

import json
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.core.config import Settings


def validate_cleanup_target(database: str, environment: str, host: str | None) -> None:
    allowed_environments = {
        ("safe_dev", "local"),
        ("safe_test", "local"),
        ("safe_test", "test"),
    }
    loopback_hosts = {"127.0.0.1", "localhost", "::1"}
    if (database, environment) not in allowed_environments or (
        host is not None and host.lower() not in loopback_hosts
    ):
        raise SystemExit(
            "Solo se permite limpiar en safe_dev/local o safe_test/local o safe_test/test "
            "en loopback"
        )
    if any(os.environ.get(name) for name in ("PGHOST", "PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE")):
        raise SystemExit("No se permiten overrides de host PostgreSQL al limpiar cuentas E2E")


def main(email: str) -> None:
    if not email.startswith("qa-") or not email.endswith("@example.org"):
        raise SystemExit("Solo se permite limpiar correos qa-*@example.org")
    settings = Settings()
    database_url = make_url(settings.sync_database_url())
    validate_cleanup_target(
        database_url.database or "", settings.environment, database_url.host
    )
    engine = create_engine(database_url)
    try:
        with engine.begin() as connection:
            database = connection.scalar(text("SELECT current_database()"))
            validate_cleanup_target(database, settings.environment, database_url.host)
            connection.execute(
                text(
                    "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
                    "(SELECT empresa_id FROM public.empresa WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)) "
                    "OR usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.aceptacion_legal WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.pago p USING public.suscripcion s "
                    "WHERE p.suscripcion_id=s.suscripcion_id AND s.usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo)=:email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.suscripcion WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo)=:email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.metodo_pago WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo)=:email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.sesion_usuario WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.log_sistema WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text(
                    "DELETE FROM public.empresa WHERE usuario_id IN "
                    "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
                ),
                {"email": email.lower()},
            )
            connection.execute(
                text("DELETE FROM public.usuario WHERE lower(correo) = :email"),
                {"email": email.lower()},
            )
    finally:
        engine.dispose()

    for message_file in settings.email_sink_dir.glob("*.json"):
        try:
            message = json.loads(message_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if message.get("to") == email:
            Path(message_file).unlink()


if __name__ == "__main__":
    main(sys.argv[1])
