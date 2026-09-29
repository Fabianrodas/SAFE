"""Limpia la cuenta sintética creada por el browser E2E en safe_dev."""

import json
import sys
from pathlib import Path

from sqlalchemy import create_engine, text

from app.core.config import Settings


def main(email: str) -> None:
    if not email.startswith("qa-") or not email.endswith("@example.org"):
        raise SystemExit("Solo se permite limpiar correos qa-*@example.org")
    settings = Settings()
    engine = create_engine(settings.sync_database_url())
    try:
        with engine.begin() as connection:
            database = connection.scalar(text("SELECT current_database()"))
            if database != "safe_dev" or settings.environment != "local":
                raise SystemExit("La limpieza solo opera en safe_dev local")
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
