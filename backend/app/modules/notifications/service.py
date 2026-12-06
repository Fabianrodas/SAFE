"""Use cases for reminder preferences, idempotent notification delivery, and inbox reads."""

from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cursor import decode_cursor, encode_cursor
from app.core.errors import NotFoundError, UnprocessableError
from app.modules.notifications.events import normalize_destination
from app.modules.notifications.outbox import enqueue_outbox_event
from app.modules.notifications.schemas import (
    MarkNotificationReadResponse,
    NotificationItem,
    NotificationListResponse,
    ReminderPatchRequest,
    ReminderResponse,
)

ECUADOR_TIMEZONE = ZoneInfo("America/Guayaquil")


def ecuador_today() -> date:
    return datetime.now(ECUADOR_TIMEZONE).date()


_REMINDER_UPDATE = text(
    "UPDATE public.obligacion_empresa instance SET recordatorio_activo=:active, "
    "antelacion_dias=:days,recordatorio_at=:reminder_at,updated_at=now() "
    "FROM public.empresa company "
    "WHERE instance.empresa_id=company.empresa_id AND company.usuario_id=:user_id "
    "AND instance.empresa_id=:company_id AND instance.obligacion_empresa_id=:obligation_id "
    "AND instance.estado NOT IN ('CUMPLIDA','NO_APLICA') "
    "AND instance.retirada_perfil_en IS NULL AND instance.estado_calculo='CALCULADA' "
    "RETURNING instance.obligacion_empresa_id,instance.recordatorio_activo,"
    "instance.antelacion_dias,instance.recordatorio_at"
)
_REMINDER_CONTEXT = text(
    "SELECT instance.fecha_limite FROM public.obligacion_empresa instance "
    "JOIN public.empresa company ON company.empresa_id=instance.empresa_id "
    "WHERE company.usuario_id=:user_id AND company.estado='ACTIVA' "
    "AND instance.empresa_id=:company_id AND instance.obligacion_empresa_id=:obligation_id "
    "AND instance.estado NOT IN ('CUMPLIDA','NO_APLICA') "
    "AND instance.retirada_perfil_en IS NULL AND instance.estado_calculo='CALCULADA'"
)
_LIST_NOTIFICATIONS = text(
    "SELECT notificacion_empresa_id,empresa_id,tipo,titulo,mensaje,prioridad,leida,"
    "enlace_destino,created_at "
    "FROM public.notificacion_empresa WHERE destinatario_usuario_id=:user_id "
    "AND canal='INTERNO' AND (CAST(:cursor_at AS timestamptz) IS NULL OR "
    "(created_at,notificacion_empresa_id)<(CAST(:cursor_at AS timestamptz),"
    "CAST(:cursor_id AS uuid))) "
    "ORDER BY created_at DESC,notificacion_empresa_id DESC LIMIT :limit"
)
_COUNT_UNREAD = text(
    "SELECT count(*) FROM public.notificacion_empresa "
    "WHERE destinatario_usuario_id=:user_id AND canal='INTERNO' AND NOT leida"
)
_MARK_READ = text(
    "UPDATE public.notificacion_empresa SET leida=true,read_at=COALESCE(read_at,now()) "
    "WHERE destinatario_usuario_id=:user_id AND canal='INTERNO' "
    "AND notificacion_empresa_id=:notification_id "
    "RETURNING notificacion_empresa_id,leida,read_at"
)
_PREFERENCES = text(
    "SELECT notificaciones_internas,notificaciones_correo,recordatorios_tributarios "
    "FROM public.preferencia_usuario WHERE usuario_id=:user_id"
)
_REMINDER_CANDIDATES = text(
    "SELECT instance.empresa_id,instance.obligacion_empresa_id,obligation.nombre,"
    "instance.fecha_limite "
    "FROM public.obligacion_empresa instance "
    "JOIN public.empresa company ON company.empresa_id=instance.empresa_id "
    "JOIN public.obligacion obligation ON obligation.obligacion_id=instance.obligacion_id "
    "WHERE company.usuario_id=:user_id AND company.estado='ACTIVA' "
    "AND instance.recordatorio_activo AND instance.estado NOT IN ('CUMPLIDA','NO_APLICA') "
    "AND instance.retirada_perfil_en IS NULL "
    "AND instance.estado_calculo='CALCULADA' "
    "AND instance.antelacion_dias BETWEEN 1 AND 90 "
    "AND instance.fecha_limite - instance.antelacion_dias<=:as_of "
    "AND instance.fecha_limite>=:as_of "
    "AND NOT EXISTS (SELECT 1 FROM public.notificacion_empresa sent "
    "WHERE sent.dedupe_key='tax-reminder:'||CAST(:user_id AS text)||':'||"
    "instance.obligacion_empresa_id::text) "
    "ORDER BY instance.fecha_limite,obligation.codigo LIMIT 100"
)
_INSERT_NOTIFICATION = text(
    "INSERT INTO public.notificacion_empresa (empresa_id,destinatario_usuario_id,dedupe_key,"
    "tipo,titulo,mensaje,prioridad,canal,estado_envio,leida,enlace_destino,sent_at) "
    "VALUES (:company_id,:user_id,:dedupe_key,'RECORDATORIO_TRIBUTARIO',:title,:message,"
    "'NORMAL',CAST(:channel AS varchar),"
    "CASE WHEN CAST(:channel AS varchar)='INTERNO' THEN 'ENVIADO' ELSE 'PENDIENTE' END,"
    "CAST(:channel AS varchar)<>'INTERNO',:target,"
    "CASE WHEN CAST(:channel AS varchar)='INTERNO' THEN now() END) "
    "ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING "
    "RETURNING notificacion_empresa_id,titulo,mensaje"
)
_USER_EMAIL = text("SELECT correo FROM public.usuario WHERE usuario_id=:user_id")


async def update_reminder(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    obligation_id: UUID,
    payload: ReminderPatchRequest,
) -> ReminderResponse:
    due_date = await session.scalar(
        _REMINDER_CONTEXT,
        {
            "user_id": user_id,
            "company_id": company_id,
            "obligation_id": obligation_id,
        },
    )
    if due_date is None:
        raise NotFoundError(
            "OBLIGATION_INSTANCE_NOT_FOUND", "No encontramos la obligación solicitada."
        )
    if payload.activo:
        today = ecuador_today()
        maximum_lead_days = (due_date - today).days
        if payload.dias_anticipacion > maximum_lead_days:
            if maximum_lead_days > 0:
                message = (
                    f"Con la fecha actual, puedes programar el aviso con hasta "
                    f"{maximum_lead_days} días de anticipación."
                )
            else:
                message = "La fecha límite ya llegó; no se puede programar un aviso previo."
            raise UnprocessableError(
                "OBLIGATION_REMINDER_DATE_PASSED",
                message,
                field_errors={"dias_anticipacion": [message]},
            )
    reminder_at = (
        datetime.combine(
            due_date - timedelta(days=payload.dias_anticipacion),
            time.min,
            tzinfo=ECUADOR_TIMEZONE,
        )
        if payload.activo
        else None
    )
    row = (
        (
            await session.execute(
                _REMINDER_UPDATE,
                {
                    "user_id": user_id,
                    "company_id": company_id,
                    "obligation_id": obligation_id,
                    "active": payload.activo,
                    "days": payload.dias_anticipacion,
                    "reminder_at": reminder_at,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "OBLIGATION_INSTANCE_NOT_FOUND", "No encontramos la obligación solicitada."
        )
    return ReminderResponse(
        id=row["obligacion_empresa_id"],
        activo=row["recordatorio_activo"],
        dias_anticipacion=row["antelacion_dias"],
    )


async def list_notifications(
    session: AsyncSession, user_id: UUID, limit: int = 100, cursor: str | None = None
) -> NotificationListResponse:
    cursor_at, cursor_id = decode_cursor(cursor) if cursor else (None, None)
    rows = list(
        (
            await session.execute(
                _LIST_NOTIFICATIONS,
                {
                    "user_id": user_id,
                    "limit": limit + 1,
                    "cursor_at": cursor_at,
                    "cursor_id": cursor_id,
                },
            )
        ).mappings()
    )
    page = rows[:limit]
    unread = await session.scalar(_COUNT_UNREAD, {"user_id": user_id})
    return NotificationListResponse(
        items=[
            NotificationItem(
                id=row["notificacion_empresa_id"],
                empresa_id=row["empresa_id"],
                tipo=row["tipo"],
                titulo=row["titulo"],
                mensaje=row["mensaje"],
                prioridad=row["prioridad"],
                leida=row["leida"],
                enlace_destino=normalize_destination(row["enlace_destino"]),
                created_at=row["created_at"],
            )
            for row in page
        ],
        next_cursor=(
            encode_cursor(page[-1]["created_at"], page[-1]["notificacion_empresa_id"])
            if len(rows) > limit
            else None
        ),
        unread_count=int(unread or 0),
    )


async def mark_notification_read(
    session: AsyncSession, user_id: UUID, notification_id: UUID
) -> MarkNotificationReadResponse:
    row = (
        (
            await session.execute(
                _MARK_READ, {"user_id": user_id, "notification_id": notification_id}
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("NOTIFICATION_NOT_FOUND", "No encontramos la notificación solicitada.")
    return MarkNotificationReadResponse(
        id=row["notificacion_empresa_id"], leida=row["leida"], read_at=row["read_at"]
    )


async def process_reminders(
    session: AsyncSession, user_id: UUID, as_of: date
) -> tuple[list[dict[str, Any]], str | None]:
    preferences = (
        (await session.execute(_PREFERENCES, {"user_id": user_id})).mappings().one_or_none()
    )
    # Sin fila guardada rigen los valores por defecto del producto (todo encendido), igual
    # que en los avisos de solicitudes; cada canal se decide por separado.
    if preferences is not None and not preferences["recordatorios_tributarios"]:
        return [], None
    internal = preferences is None or bool(preferences["notificaciones_internas"])
    wants_email = preferences is None or bool(preferences["notificaciones_correo"])
    if not internal and not wants_email:
        return [], None

    candidates = (
        await session.execute(_REMINDER_CANDIDATES, {"user_id": user_id, "as_of": as_of})
    ).mappings()
    email = None
    if wants_email:
        email = await session.scalar(_USER_EMAIL, {"user_id": user_id})
    created: list[dict[str, Any]] = []
    for row in candidates:
        title = f"Vence pronto: {row['nombre']}"
        message = f"{row['nombre']} vence el {row['fecha_limite']:%d/%m/%Y}."
        dedupe_key = f"tax-reminder:{user_id}:{row['obligacion_empresa_id']}"
        inserted = (
            (
                await session.execute(
                    _INSERT_NOTIFICATION,
                    {
                        "company_id": row["empresa_id"],
                        "user_id": user_id,
                        "dedupe_key": dedupe_key,
                        "title": title,
                        "message": message,
                        "target": f"/app/obligaciones/{row['obligacion_empresa_id']}",
                        "channel": "INTERNO" if internal else "CORREO",
                    },
                )
            )
            .mappings()
            .one_or_none()
        )
        if inserted is not None:
            created.append(dict(inserted))
            if email:
                await enqueue_outbox_event(
                    session,
                    event_type="notification.email_requested",
                    idempotency_key=f"{dedupe_key}:email",
                    payload={
                        "notification_id": str(inserted["notificacion_empresa_id"]),
                        "user_id": str(user_id),
                    },
                )
    return created, email
