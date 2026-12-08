"""Retención: purga diaria e idempotente de datos operativos vencidos.

Se conservan los eventos `DEAD` de la outbox (requieren revisión) y los avisos visibles al usuario.
"""

import time
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# Más que CATCH_UP_DAYS de los resúmenes: una clave purgada no vuelve a encolarse por recuperación.
OUTBOX_PROCESSED_DAYS = 30
SESSION_DAYS = 30
TOKEN_DAYS = 30
SYSTEM_LOG_DAYS = 90
EMAIL_SINK_DAYS = 7

_PURGES = (
    (
        "outbox_event",
        "status='PROCESSED' AND processed_at < now() - make_interval(days => :days)",
        OUTBOX_PROCESSED_DAYS,
    ),
    (
        "sesion_usuario",
        "COALESCE(fecha_cierre, fecha_expiracion) < now() - make_interval(days => :days)",
        SESSION_DAYS,
    ),
    (
        "token_usuario",
        "COALESCE(used_at, expires_at) < now() - make_interval(days => :days)",
        TOKEN_DAYS,
    ),
    ("log_sistema", "created_at < now() - make_interval(days => :days)", SYSTEM_LOG_DAYS),
)


async def purge_expired_records(session: AsyncSession) -> dict[str, int]:
    """Borra filas vencidas; el llamador confirma la transacción."""
    deleted: dict[str, int] = {}
    for table, condition, days in _PURGES:
        result = await session.execute(
            text(f"DELETE FROM public.{table} WHERE {condition}"),  # noqa: S608 - SQL fijo
            {"days": days},
        )
        deleted[table] = getattr(result, "rowcount", 0) or 0
    return deleted


def purge_email_sink(directory: Path, *, now: float | None = None) -> int:
    """Borra del buzón local los correos con más de EMAIL_SINK_DAYS días."""
    if not directory.is_dir():
        return 0
    cutoff = (now if now is not None else time.time()) - EMAIL_SINK_DAYS * 86_400
    removed = 0
    for path in directory.rglob("*"):
        if path.is_file() and path.stat().st_mtime < cutoff:
            path.unlink(missing_ok=True)
            removed += 1
    return removed
