"""Authenticated collaborator notification preferences and private inbox."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cursor import decode_cursor, encode_cursor
from app.core.errors import NotFoundError
from app.modules.collaborators.notification_schemas import (
    CollaboratorNotification,
    CollaboratorNotificationCategory,
    CollaboratorNotificationFrequency,
    CollaboratorNotificationPreference,
    CollaboratorNotificationPreferencePatch,
    CollaboratorNotificationPreferencesResponse,
    CollaboratorNotificationReadResponse,
    CollaboratorNotificationsResponse,
)
from app.modules.collaborators.profile import get_own_collaborator_profile
from app.modules.notifications.outbox import enqueue_outbox_event

_DEFAULTS: tuple[CollaboratorNotificationPreference, ...] = (
    CollaboratorNotificationPreference(
        categoria=CollaboratorNotificationCategory.NEW_REQUEST,
        correo_activo=True,
        frecuencia=CollaboratorNotificationFrequency.INMEDIATA,
    ),
    CollaboratorNotificationPreference(
        categoria=CollaboratorNotificationCategory.APPOINTMENT_REMINDER,
        correo_activo=True,
        frecuencia=CollaboratorNotificationFrequency.INMEDIATA,
    ),
    CollaboratorNotificationPreference(
        categoria=CollaboratorNotificationCategory.CANCELLATION_RESCHEDULE,
        correo_activo=True,
        frecuencia=CollaboratorNotificationFrequency.INMEDIATA,
    ),
    CollaboratorNotificationPreference(
        categoria=CollaboratorNotificationCategory.NEW_REVIEW,
        correo_activo=True,
        frecuencia=CollaboratorNotificationFrequency.SEMANAL,
    ),
    CollaboratorNotificationPreference(
        categoria=CollaboratorNotificationCategory.PRODUCT_UPDATES,
        correo_activo=True,
        frecuencia=CollaboratorNotificationFrequency.SEMANAL,
    ),
)

_READ_PREFERENCES = text(
    "SELECT categoria,correo_activo,frecuencia "
    "FROM public.preferencia_notificacion_colaborador WHERE colaborador_id=:id"
)
_UPSERT_PREFERENCE = text(
    "INSERT INTO public.preferencia_notificacion_colaborador "
    "(colaborador_id,categoria,correo_activo,frecuencia) "
    "VALUES (:id,:category,:email,:frequency) "
    "ON CONFLICT (colaborador_id,categoria) DO UPDATE SET "
    "correo_activo=COALESCE(:email_patch,preferencia_notificacion_colaborador.correo_activo), "
    "frecuencia=COALESCE(:frequency_patch,preferencia_notificacion_colaborador.frecuencia), "
    "updated_at=clock_timestamp() "
    "RETURNING categoria,correo_activo,frecuencia"
)
_LIST_INBOX = text(
    "SELECT notificacion_colaborador_id,tipo,titulo,mensaje,prioridad,leida,"
    "enlace_destino,created_at "
    "FROM public.notificacion_colaborador "
    "WHERE colaborador_id=:id AND canal='INTERNO' "
    "AND (CAST(:cursor_at AS timestamptz) IS NULL OR "
    "(created_at,notificacion_colaborador_id)<(CAST(:cursor_at AS timestamptz),"
    "CAST(:cursor_id AS uuid))) "
    "ORDER BY created_at DESC,notificacion_colaborador_id DESC LIMIT :limit"
)
_COUNT_UNREAD = text(
    "SELECT count(*) FROM public.notificacion_colaborador "
    "WHERE colaborador_id=:id AND canal='INTERNO' AND NOT leida"
)
_MARK_READ = text(
    "UPDATE public.notificacion_colaborador SET leida=true,"
    "read_at=COALESCE(read_at,clock_timestamp()) "
    "WHERE colaborador_id=:collaborator_id AND canal='INTERNO' "
    "AND notificacion_colaborador_id=:notification_id "
    "RETURNING notificacion_colaborador_id,leida,read_at"
)
_CREATE_NOTIFICATION = text(
    "INSERT INTO public.notificacion_colaborador "
    "(colaborador_id,tipo,titulo,mensaje,prioridad,canal,estado_envio,sent_at,enlace_destino,"
    "dedupe_key) "
    "VALUES (:collaborator_id,:category,:title,:message,:priority,'INTERNO','ENVIADO',"
    "clock_timestamp(),:link,:dedupe_key) "
    "ON CONFLICT (colaborador_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING "
    "RETURNING notificacion_colaborador_id"
)
_GET_DELIVERY_PREFERENCE = text(
    "SELECT COALESCE(preference.correo_activo,:default_email) AS correo_activo,"
    "COALESCE(preference.frecuencia,:default_frequency) AS frecuencia "
    "FROM public.colaborador collaborator "
    "LEFT JOIN public.preferencia_notificacion_colaborador preference "
    "ON preference.colaborador_id=collaborator.colaborador_id "
    "AND preference.categoria=:category "
    "WHERE collaborator.colaborador_id=:collaborator_id"
)


async def get_own_notification_preferences(
    session: AsyncSession, user_id: UUID
) -> CollaboratorNotificationPreferencesResponse:
    profile = await get_own_collaborator_profile(session, user_id)
    stored_rows = (await session.execute(_READ_PREFERENCES, {"id": profile.id})).mappings()
    stored = {
        row["categoria"]: CollaboratorNotificationPreference(
            categoria=row["categoria"],
            correo_activo=row["correo_activo"],
            frecuencia=row["frecuencia"],
        )
        for row in stored_rows
    }
    return CollaboratorNotificationPreferencesResponse(
        items=[stored.get(item.categoria, item) for item in _DEFAULTS]
    )


async def update_own_notification_preference(
    session: AsyncSession,
    user_id: UUID,
    category: CollaboratorNotificationCategory,
    payload: CollaboratorNotificationPreferencePatch,
) -> CollaboratorNotificationPreference:
    profile = await get_own_collaborator_profile(session, user_id)
    default = next(item for item in _DEFAULTS if item.categoria == category)
    row = (
        (
            await session.execute(
                _UPSERT_PREFERENCE,
                {
                    "id": profile.id,
                    "category": category.value,
                    "email": payload.correo_activo
                    if payload.correo_activo is not None
                    else default.correo_activo,
                    "frequency": payload.frecuencia.value
                    if payload.frecuencia is not None
                    else default.frecuencia.value,
                    "email_patch": payload.correo_activo,
                    "frequency_patch": (
                        payload.frecuencia.value if payload.frecuencia is not None else None
                    ),
                },
            )
        )
        .mappings()
        .one()
    )
    return CollaboratorNotificationPreference(
        categoria=row["categoria"],
        correo_activo=row["correo_activo"],
        frecuencia=row["frecuencia"],
    )


async def list_own_notifications(
    session: AsyncSession, user_id: UUID, limit: int = 50, cursor: str | None = None
) -> CollaboratorNotificationsResponse:
    profile = await get_own_collaborator_profile(session, user_id)
    cursor_at, cursor_id = decode_cursor(cursor) if cursor else (None, None)
    rows = list(
        (
            await session.execute(
                _LIST_INBOX,
                {
                    "id": profile.id,
                    "limit": limit + 1,
                    "cursor_at": cursor_at,
                    "cursor_id": cursor_id,
                },
            )
        ).mappings()
    )
    page = rows[:limit]
    unread = await session.scalar(_COUNT_UNREAD, {"id": profile.id})
    return CollaboratorNotificationsResponse(
        items=[
            CollaboratorNotification(
                id=row["notificacion_colaborador_id"],
                tipo=row["tipo"],
                titulo=row["titulo"],
                mensaje=row["mensaje"],
                prioridad=row["prioridad"],
                leida=row["leida"],
                enlace_destino=row["enlace_destino"],
                created_at=row["created_at"],
            )
            for row in page
        ],
        next_cursor=(
            encode_cursor(page[-1]["created_at"], page[-1]["notificacion_colaborador_id"])
            if len(rows) > limit
            else None
        ),
        unread_count=int(unread or 0),
    )


async def mark_own_notification_read(
    session: AsyncSession, user_id: UUID, notification_id: UUID
) -> CollaboratorNotificationReadResponse:
    profile = await get_own_collaborator_profile(session, user_id)
    row = (
        (
            await session.execute(
                _MARK_READ,
                {"collaborator_id": profile.id, "notification_id": notification_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "COLLABORATOR_NOTIFICATION_NOT_FOUND", "No encontramos la notificación."
        )
    return CollaboratorNotificationReadResponse(
        id=row["notificacion_colaborador_id"], leida=row["leida"], read_at=row["read_at"]
    )


async def create_collaborator_notification(
    session: AsyncSession,
    *,
    collaborator_id: UUID,
    category: CollaboratorNotificationCategory,
    title: str,
    message: str,
    priority: str,
    destination: str,
    dedupe_key: str | None = None,
) -> None:
    """Persist an in-app notification and eligible email job in the same transaction."""
    notification_id = await session.scalar(
        _CREATE_NOTIFICATION,
        {
            "collaborator_id": collaborator_id,
            "category": category.value,
            "title": title,
            "message": message,
            "priority": priority,
            "link": destination,
            "dedupe_key": dedupe_key,
        },
    )
    if notification_id is None:
        return
    default = next(item for item in _DEFAULTS if item.categoria == category)
    preference = (
        (
            await session.execute(
                _GET_DELIVERY_PREFERENCE,
                {
                    "collaborator_id": collaborator_id,
                    "category": category.value,
                    "default_email": default.correo_activo,
                    "default_frequency": default.frecuencia.value,
                },
            )
        )
        .mappings()
        .one()
    )
    if (
        preference["correo_activo"]
        and preference["frecuencia"] == CollaboratorNotificationFrequency.INMEDIATA.value
    ):
        await enqueue_outbox_event(
            session,
            event_type="collaborator.notification_email_requested",
            idempotency_key=f"collaborator-notification:{notification_id}:email",
            payload={"notification_id": str(notification_id)},
        )
