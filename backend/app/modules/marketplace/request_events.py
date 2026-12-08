"""Avisos de eventos de solicitud y cita del marketplace (destinatario, texto y destino).

El contrato de preferencias y deduplicación está en `app.modules.notifications.events`.
"""

from enum import StrEnum
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.collaborator import create_collaborator_notification
from app.modules.notifications.collaborator_schemas import CollaboratorNotificationCategory
from app.modules.notifications.events import create_company_notification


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
