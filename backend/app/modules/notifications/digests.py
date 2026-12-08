"""Resúmenes de correo diarios, semanales y mensuales.

El worker agenda cada día un job idempotente por destinatario y periodo vencido.
Al entregarlo se vuelve a comprobar la preferencia (pudo cambiar) y no se envía
nada si el periodo no tuvo notificaciones. Los periodos son días de Ecuador,
igual que el agendado diario: un día va de medianoche a medianoche en Guayaquil.
"""

from datetime import date, datetime, time, timedelta
from typing import Any, Protocol
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.outbox import OutboxEvent, enqueue_outbox_event

DIGEST_EVENT = "notification.digest_requested"
ECUADOR = ZoneInfo("America/Guayaquil")
# ponytail: recupera hasta una semana sin el worker encendido; la purga de la outbox
# (DAT-05) debe conservar los eventos al menos este tiempo para no repetir resúmenes.
CATCH_UP_DAYS = 7
MAX_ITEMS = 20
_LABEL = {"DIARIA": "diario", "SEMANAL": "semanal", "MENSUAL": "mensual"}
_COLLABORATOR_CATEGORIES = (
    "NEW_REQUEST",
    "APPOINTMENT_REMINDER",
    "CANCELLATION_RESCHEDULE",
    "NEW_REVIEW",
    "PRODUCT_UPDATES",
)
# Por defecto (sin fila de preferencia): NEW_REVIEW semanal, el resto inmediata,
# igual que el envío inmediato del worker.


class DigestMailer(Protocol):
    async def send_notification_once(
        self, *, email: str, title: str, message: str, idempotency_key: str
    ) -> None: ...


def digest_windows(today: date) -> dict[str, tuple[date, date]]:
    """Frecuencias que vencen hoy y su periodo [desde, hasta)."""
    windows = {"DIARIA": (today - timedelta(days=1), today)}
    if today.weekday() == 0:
        windows["SEMANAL"] = (today - timedelta(days=7), today)
    if today.day == 1:
        previous = (today - timedelta(days=1)).replace(day=1)
        windows["MENSUAL"] = (previous, today)
    return windows


def _bounds(payload: dict[str, Any]) -> dict[str, datetime]:
    return {
        "desde": datetime.combine(date.fromisoformat(payload["desde"]), time.min, tzinfo=ECUADOR),
        "hasta": datetime.combine(date.fromisoformat(payload["hasta"]), time.min, tzinfo=ECUADOR),
    }


async def enqueue_recent_digest_jobs(session: AsyncSession, today: date) -> int:
    """Agenda los periodos de hoy y de los días anteriores que el worker no vio encendido.

    Las claves de idempotencia hacen que repetir un día ya agendado no cree nada.
    """
    created = 0
    for offset in range(CATCH_UP_DAYS - 1, -1, -1):
        created += await enqueue_digest_jobs(session, today - timedelta(days=offset))
    return created


async def enqueue_digest_jobs(session: AsyncSession, today: date) -> int:
    windows = digest_windows(today)
    created = 0
    collaborators = await session.execute(
        text(
            "SELECT collaborator.colaborador_id, category.categoria, "
            "COALESCE(preference.frecuencia, CASE category.categoria WHEN 'NEW_REVIEW' "
            "THEN 'SEMANAL' ELSE 'INMEDIATA' END) AS frecuencia "
            "FROM public.colaborador collaborator "
            "JOIN public.usuario account ON account.usuario_id=collaborator.usuario_id "
            "AND account.estado='ACTIVO' AND account.deleted_at IS NULL "
            "CROSS JOIN unnest(CAST(:categories AS text[])) AS category(categoria) "
            "LEFT JOIN public.preferencia_notificacion_colaborador preference "
            "ON preference.colaborador_id=collaborator.colaborador_id "
            "AND preference.categoria=category.categoria "
            "WHERE COALESCE(preference.correo_activo, true) "
            "AND COALESCE(preference.frecuencia, CASE category.categoria WHEN 'NEW_REVIEW' "
            "THEN 'SEMANAL' ELSE 'INMEDIATA' END) = ANY(CAST(:due AS text[]))"
        ),
        {"categories": list(_COLLABORATOR_CATEGORIES), "due": list(windows)},
    )
    for row in collaborators.mappings():
        desde, hasta = windows[row["frecuencia"]]
        key = (
            f"digest:COLABORADOR:{row['colaborador_id']}:{row['categoria']}:"
            f"{row['frecuencia']}:{desde.isoformat()}"
        )
        created += int(
            await enqueue_outbox_event(
                session,
                event_type=DIGEST_EVENT,
                idempotency_key=key,
                payload={
                    "kind": "COLABORADOR",
                    "colaborador_id": str(row["colaborador_id"]),
                    "categoria": row["categoria"],
                    "frecuencia": row["frecuencia"],
                    "desde": desde.isoformat(),
                    "hasta": hasta.isoformat(),
                },
            )
            is not None
        )
    company_due = [frequency for frequency in ("SEMANAL", "MENSUAL") if frequency in windows]
    if company_due:
        users = await session.execute(
            text(
                "SELECT preference.usuario_id, preference.frecuencia_resumen::text AS frecuencia "
                "FROM public.preferencia_usuario preference "
                "JOIN public.usuario account ON account.usuario_id=preference.usuario_id "
                "AND account.estado='ACTIVO' AND account.deleted_at IS NULL "
                "WHERE preference.notificaciones_correo "
                "AND preference.frecuencia_resumen::text = ANY(CAST(:due AS text[]))"
            ),
            {"due": company_due},
        )
        for row in users.mappings():
            desde, hasta = windows[row["frecuencia"]]
            created += int(
                await enqueue_outbox_event(
                    session,
                    event_type=DIGEST_EVENT,
                    idempotency_key=(
                        f"digest:EMPRESA:{row['usuario_id']}:{row['frecuencia']}:"
                        f"{desde.isoformat()}"
                    ),
                    payload={
                        "kind": "EMPRESA",
                        "usuario_id": str(row["usuario_id"]),
                        "frecuencia": row["frecuencia"],
                        "desde": desde.isoformat(),
                        "hasta": hasta.isoformat(),
                    },
                )
                is not None
            )
    return created


async def _collaborator_digest(
    session: AsyncSession, payload: dict[str, Any]
) -> tuple[str, list[str], int] | None:
    collaborator_id = UUID(payload["colaborador_id"])
    current = (
        (
            await session.execute(
                text(
                    "SELECT account.correo, COALESCE(preference.frecuencia, "
                    "CASE category.categoria WHEN 'NEW_REVIEW' THEN 'SEMANAL' "
                    "ELSE 'INMEDIATA' END) AS frecuencia, "
                    "COALESCE(preference.correo_activo, true) AS correo_activo "
                    "FROM public.colaborador collaborator "
                    "JOIN public.usuario account ON account.usuario_id=collaborator.usuario_id "
                    "AND account.estado='ACTIVO' AND account.deleted_at IS NULL "
                    "CROSS JOIN (SELECT CAST(:category AS text) AS categoria) category "
                    "LEFT JOIN public.preferencia_notificacion_colaborador preference "
                    "ON preference.colaborador_id=collaborator.colaborador_id "
                    "AND preference.categoria=category.categoria "
                    "WHERE collaborator.colaborador_id=:id"
                ),
                {"id": collaborator_id, "category": payload["categoria"]},
            )
        )
        .mappings()
        .one_or_none()
    )
    if (
        current is None
        or not current["correo_activo"]
        or current["frecuencia"] != payload["frecuencia"]
    ):
        return None
    rows = (
        (
            await session.execute(
                text(
                    "SELECT titulo, count(*) OVER () AS total FROM public.notificacion_colaborador "
                    "WHERE colaborador_id=:id AND tipo=:category AND canal='INTERNO' "
                    "AND created_at >= :desde AND created_at < :hasta "
                    "ORDER BY created_at, notificacion_colaborador_id LIMIT :limit"
                ),
                {
                    "id": collaborator_id,
                    "category": payload["categoria"],
                    "limit": MAX_ITEMS,
                    **_bounds(payload),
                },
            )
        )
        .mappings()
        .all()
    )
    if not rows:
        return None
    return str(current["correo"]), [str(row["titulo"]) for row in rows], int(rows[0]["total"])


async def _company_digest(
    session: AsyncSession, payload: dict[str, Any]
) -> tuple[str, list[str], int] | None:
    user_id = UUID(payload["usuario_id"])
    current = (
        (
            await session.execute(
                text(
                    "SELECT account.correo, preference.notificaciones_correo, "
                    "preference.frecuencia_resumen::text AS frecuencia "
                    "FROM public.usuario account JOIN public.preferencia_usuario preference "
                    "ON preference.usuario_id=account.usuario_id "
                    "WHERE account.usuario_id=:id AND account.estado='ACTIVO' "
                    "AND account.deleted_at IS NULL"
                ),
                {"id": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if (
        current is None
        or not current["notificaciones_correo"]
        or current["frecuencia"] != payload["frecuencia"]
    ):
        return None
    rows = (
        (
            await session.execute(
                text(
                    "SELECT titulo, count(*) OVER () AS total FROM public.notificacion_empresa "
                    "WHERE destinatario_usuario_id=:id AND canal='INTERNO' "
                    "AND created_at >= :desde AND created_at < :hasta "
                    "ORDER BY created_at, notificacion_empresa_id LIMIT :limit"
                ),
                {"id": user_id, "limit": MAX_ITEMS, **_bounds(payload)},
            )
        )
        .mappings()
        .all()
    )
    if not rows:
        return None
    return str(current["correo"]), [str(row["titulo"]) for row in rows], int(rows[0]["total"])


async def deliver_digest(session: AsyncSession, event: OutboxEvent, mailer: DigestMailer) -> None:
    payload = event.payload
    digest = (
        await _collaborator_digest(session, payload)
        if payload["kind"] == "COLABORADOR"
        else await _company_digest(session, payload)
    )
    if digest is None:
        return
    email, titles, total = digest
    label = _LABEL[payload["frecuencia"]]
    lines = [f"- {title}" for title in titles]
    if total > len(titles):
        lines.append(f"… y {total - len(titles)} más en SAFE.")
    message = (
        f"Hola:\n\nEste es tu resumen {label} de SAFE ({total} "
        f"{'notificación' if total == 1 else 'notificaciones'}):\n\n"
        + "\n".join(lines)
        + "\n\nPuedes cambiar la frecuencia de este correo en tu configuración."
    )
    await mailer.send_notification_once(
        email=email,
        title=f"Tu resumen {label} de SAFE",
        message=message,
        idempotency_key=f"digest-mail:{event.idempotency_key}",
    )
