"""Print the current MFA code of the local demo admin (admin@safe.ec).

Run from the repository root with ``python backend/scripts/codigo_admin.py``.
Like the seeder, it only works on the local ``safe_dev`` database.
"""

from __future__ import annotations

import asyncio
import sys
import time
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from seed_demo import validate_connection_overrides, validate_seed_target  # noqa: E402

from app.core.config import Settings, to_async_url  # noqa: E402
from app.modules.identity.totp import TOTP_PERIOD_SECONDS, hotp  # noqa: E402


async def leer_secreto(settings: Settings) -> str | None:
    engine = create_async_engine(to_async_url(settings.database_url))
    try:
        async with engine.connect() as conn:
            return (
                await conn.execute(
                    text(
                        "SELECT pgp_sym_decrypt(mfa_secret_enc, :key) FROM public.usuario "
                        "WHERE correo='admin@safe.ec' AND mfa_habilitado"
                    ),
                    {"key": settings.mfa_encryption_key.get_secret_value()},
                )
            ).scalar()
    finally:
        await engine.dispose()


def main() -> None:
    settings = Settings()
    validate_connection_overrides()
    if settings.database_url is None or settings.mfa_encryption_key is None:
        raise SystemExit("Configura SAFE_DATABASE_URL y SAFE_MFA_ENCRYPTION_KEY en backend/.env.")
    url = make_url(settings.database_url)
    validate_seed_target(
        "dev", url.database or "", settings.environment, url.host, query_params=url.query
    )
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    secreto = asyncio.run(leer_secreto(settings))
    if not secreto:
        raise SystemExit("admin@safe.ec no existe o no tiene MFA; corre primero el seeder.")
    ahora = int(time.time())
    codigo = hotp(secreto, ahora // TOTP_PERIOD_SECONDS)
    restante = TOTP_PERIOD_SECONDS - ahora % TOTP_PERIOD_SECONDS
    print(f"Código del admin: {codigo} (vence en {restante} s)")


if __name__ == "__main__":
    main()
