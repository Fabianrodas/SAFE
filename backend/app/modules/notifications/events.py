"""Contrato de eventos de aviso (SAFE-20): quién recibe qué, adónde lleva y bajo qué preferencia.

Cada aviso se emite desde una transición ya guardada de la solicitud o la cita, dentro de la misma
transacción. La bandeja de Empresa deduplica por clave; la del colaborador se apoya en el guardia
de estado de cada transición. Reintentos y eventos repetidos no duplican avisos.

Preferencias de Empresa: `notificaciones_contacto` habilita el evento; después cada canal es
independiente. `notificaciones_internas` decide si aparece en la bandeja (canal `INTERNO`) y
`notificaciones_correo` si se encola el correo. Con solo correo, el registro queda con canal
`CORREO`, fuera de la bandeja y del contador. El colaborador decide por categoría
(`CANCELLATION_RESCHEDULE` para cambios y cancelaciones).

Eventos (destinatario → destino):
- REQUEST_ACCEPTED, REQUEST_REJECTED, APPOINTMENT_COMPLETED, APPOINTMENT_CANCELLED:
  Empresa → /app/marketplace/solicitudes/{id}
- REQUEST_CANCELLED_BY_COMPANY: Colaborador → /app/solicitudes/{id}
- RESCHEDULE_PROPOSED / ACCEPTED / REJECTED: la otra parte → la solicitud, según su perfil
- Nueva solicitud y reseña nueva (Colaborador): se emiten donde ocurre la transición
  (reservas, pagos y reseñas), con destino a la solicitud o a /app/perfil/resenas.
"""

from enum import StrEnum
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.collaborators.notification_schemas import CollaboratorNotificationCategory
from app.modules.collaborators.notifications import create_collaborator_notification
from app.modules.notifications.outbox import enqueue_outbox_event


class RequestEvent(StrEnum):
    REQUEST_ACCEPTED = "REQUEST_ACCEPTED"
    REQUEST_REJECTED = "REQUEST_REJECTED"
    APPOINTMENT_COMPLETED = "APPOINTMENT_COMPLETED"
    APPOINTMENT_CANCELLED = "APPOINTMENT_CANCELLED"
    RESCHEDULE_PROPOSED = "RESCHEDULE_PROPOSED"
    RESCHEDULE_ACCEPTED = "RESCHEDULE_ACCEPTED"
    RESCHEDULE_REJECTED = "RESCHEDULE_REJECTED"
    REQUEST_CANCELLED_BY_COMPANY = "REQUEST_CANCELLED_BY_COMPANY"


Recipient = Literal["company", "collaborator"]

# (título, mensaje con {profesional}/{empresa}/{servicio}, prioridad)
_COPY: dict[RequestEvent, tuple[str, str, str]] = {
    RequestEvent.REQUEST_ACCEPTED: (
        "Tu solicitud fue aceptada",
        "{profesional} aceptó tu solicitud de {servicio}. Ya puedes ver sus datos de contacto.",
        "ALTA",
    ),
    RequestEvent.REQUEST_REJECTED: (
        "Tu solicitud no fue aceptada",
        "{profesional} no pudo atender tu solicitud de {servicio}. Revisa el detalle.",
        "ALTA",
    ),
    RequestEvent.APPOINTMENT_COMPLETED: (
        "Tu cita fue finalizada",
        "{profesional} marcó como finalizada la cita de {servicio}. Puedes dejar una reseña.",
        "NORMAL",
    ),
    RequestEvent.APPOINTMENT_CANCELLED: (
        "Tu cita fue cancelada",
        "{profesional} canceló la cita de {servicio}. Tus datos de contacto siguen disponibles.",
        "ALTA",
    ),
    RequestEvent.RESCHEDULE_PROPOSED: (
        "Nueva propuesta de horario",
        "{otra_parte} propone cambiar el horario de {servicio}. Revísala y responde.",
        "ALTA",
    ),
    RequestEvent.RESCHEDULE_ACCEPTED: (
        "Aceptaron tu cambio de horario",
        "{otra_parte} aceptó el nuevo horario de {servicio}.",
        "NORMAL",
    ),
    RequestEvent.RESCHEDULE_REJECTED: (
        "Rechazaron tu cambio de horario",
        "{otra_parte} no aceptó el nuevo horario de {servicio}; la cita sigue como estaba.",
        "NORMAL",
    ),
    RequestEvent.REQUEST_CANCELLED_BY_COMPANY: (
        "Una empresa canceló su solicitud",
        "{otra_parte} canceló la solicitud de {servicio}.",
        "NORMAL",
    ),
}

_REQUEST_CONTEXT = text(
    "SELECT request.empresa_id,company.usuario_id AS company_user_id,"
    "request.colaborador_id,"
    "COALESCE(company.nombre_comercial,company.razon_social,'Una empresa') AS empresa,"
    "person.nombres||' '||person.apellidos AS profesional,"
    "COALESCE(service.nombre,'tu solicitud') AS servicio "
    "FROM public.solicitud_contacto request "
    "JOIN public.empresa company ON company.empresa_id=request.empresa_id "
    "JOIN public.colaborador professional ON professional.colaborador_id=request.colaborador_id "
    "JOIN public.usuario person ON person.usuario_id=professional.usuario_id "
    "LEFT JOIN public.servicio_profesional service ON service.servicio_id=request.servicio_id "
    "WHERE request.solicitud_contacto_id=:request_id"
)
# Solo estas columnas pueden gobernar un aviso de Empresa (nunca texto de entrada).
_COMPANY_PREFERENCE_COLUMNS = {"notificaciones_contacto", "notificaciones_suscripcion"}
_COMPANY_PREFERENCES = text(
    "SELECT notificaciones_internas,notificaciones_correo,"
    "notificaciones_contacto,notificaciones_suscripcion "
    "FROM public.preferencia_usuario WHERE usuario_id=:user_id"
)
_INSERT_COMPANY_NOTIFICATION = text(
    "INSERT INTO public.notificacion_empresa (empresa_id,destinatario_usuario_id,dedupe_key,"
    "tipo,titulo,mensaje,prioridad,canal,estado_envio,leida,enlace_destino,sent_at) "
    "VALUES (:company_id,:user_id,:dedupe_key,:tipo,:title,:message,:priority,"
    "CAST(:channel AS varchar),"
    "CASE WHEN CAST(:channel AS varchar)='INTERNO' THEN 'ENVIADO' ELSE 'PENDIENTE' END,"
    "CAST(:channel AS varchar)<>'INTERNO',:destination,"
    "CASE WHEN CAST(:channel AS varchar)='INTERNO' THEN now() END) "
    "ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING "
    "RETURNING notificacion_empresa_id"
)


async def create_company_notification(
    session: AsyncSession,
    *,
    company_id: UUID | None,
    user_id: UUID,
    dedupe_key: str,
    tipo: str,
    title: str,
    message: str,
    destination: str,
    priority: str = "NORMAL",
    preference: str | None = "notificaciones_contacto",
) -> UUID | None:
    """Guarda un aviso en la bandeja del usuario y, si corresponde, encola su correo.

    Sin `company_id` el aviso es del usuario (Administración). Con `preference=None` solo deciden
    los canales. Devuelve `None` cuando las preferencias lo apagan o el evento ya se había emitido.
    """
    if preference is not None and preference not in _COMPANY_PREFERENCE_COLUMNS:
        raise ValueError(f"Preferencia de aviso desconocida: {preference}")
    stored = (
        (await session.execute(_COMPANY_PREFERENCES, {"user_id": user_id})).mappings().one_or_none()
    )
    # Sin fila guardada rigen los valores por defecto del producto: todo encendido.
    if stored is not None and preference is not None and not stored[preference]:
        return None
    internal = stored is None or bool(stored["notificaciones_internas"])
    email = stored is None or bool(stored["notificaciones_correo"])
    if not internal and not email:
        return None
    notification_id: UUID | None = await session.scalar(
        _INSERT_COMPANY_NOTIFICATION,
        {
            "company_id": company_id,
            "user_id": user_id,
            "dedupe_key": dedupe_key,
            "tipo": tipo,
            "title": title,
            "message": message,
            "priority": priority,
            "destination": destination,
            "channel": "INTERNO" if internal else "CORREO",
        },
    )
    if notification_id is not None and email:
        await enqueue_outbox_event(
            session,
            event_type="notification.email_requested",
            idempotency_key=f"{dedupe_key}:email",
            payload={"notification_id": str(notification_id), "user_id": str(user_id)},
        )
    return notification_id


async def notify_request_event(
    session: AsyncSession,
    *,
    request_id: UUID,
    event: RequestEvent,
    recipient: Recipient,
    discriminator: str = "",
) -> None:
    """Emite el aviso de un evento de solicitud/cita al destinatario indicado.

    `discriminator` separa eventos repetibles de una misma solicitud (por ejemplo, cada propuesta
    de reprogramación); sin él, cada evento se emite una sola vez por solicitud. La bandeja de
    Empresa deduplica por clave; la del colaborador no tiene esa columna y se apoya en que cada
    transición está protegida por su estado (una segunda llamada falla antes de llegar aquí).
    """
    context = (
        (await session.execute(_REQUEST_CONTEXT, {"request_id": request_id}))
        .mappings()
        .one_or_none()
    )
    if context is None:
        return
    title, template, priority = _COPY[event]
    other_party = context["profesional"] if recipient == "company" else context["empresa"]
    message = template.format(
        profesional=context["profesional"],
        servicio=context["servicio"],
        otra_parte=other_party,
    )
    key = f"request:{request_id}:{event.value}:{recipient}" + (
        f":{discriminator}" if discriminator else ""
    )
    if recipient == "company":
        await create_company_notification(
            session,
            company_id=context["empresa_id"],
            user_id=context["company_user_id"],
            dedupe_key=key,
            tipo=event.value,
            title=title,
            message=message,
            destination=f"/app/marketplace/solicitudes/{request_id}",
            priority=priority,
        )
        return
    category = CollaboratorNotificationCategory.CANCELLATION_RESCHEDULE
    await create_collaborator_notification(
        session,
        collaborator_id=context["colaborador_id"],
        category=category,
        title=title,
        message=message,
        priority=priority,
        destination=f"/app/solicitudes/{request_id}",
    )


_ACTIVE_ADMINS = text(
    "SELECT account.usuario_id FROM public.usuario account "
    "JOIN public.rol role ON role.rol_id=account.rol_id "
    "WHERE role.codigo='ADMIN' AND account.estado='ACTIVO' AND account.deleted_at IS NULL "
    "ORDER BY account.usuario_id"
)


class AdminEvent(StrEnum):
    NEW_APPLICATION = "NEW_APPLICATION"
    NEW_INCIDENT = "NEW_INCIDENT"


async def notify_admins(
    session: AsyncSession,
    *,
    event: AdminEvent,
    subject_id: UUID,
    title: str,
    message: str,
    destination: str,
    priority: str = "NORMAL",
) -> None:
    """Avisa a cada administrador activo; cada uno decide bandeja y correo en sus preferencias.

    La clave `admin:{evento}:{id}:{admin}` hace idempotente el reintento de la misma transición.
    """
    for admin_id in (await session.execute(_ACTIVE_ADMINS)).scalars():
        await create_company_notification(
            session,
            company_id=None,
            user_id=admin_id,
            dedupe_key=f"admin:{event.value}:{subject_id}:{admin_id}",
            tipo=event.value,
            title=title,
            message=message,
            destination=destination,
            priority=priority,
            preference=None,
        )


def normalize_destination(destination: str | None) -> str | None:
    """Avisos antiguos apuntaban a `/app/obligaciones?obligation=ID`; la ruta real es `/ID`."""
    if destination and destination.startswith("/app/obligaciones?obligation="):
        return "/app/obligaciones/" + destination.split("=", 1)[1]
    return destination


__all__: list[Any] = [
    "AdminEvent",
    "RequestEvent",
    "create_company_notification",
    "normalize_destination",
    "notify_admins",
    "notify_request_event",
]
