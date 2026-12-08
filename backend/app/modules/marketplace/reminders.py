"""Recordatorio de cita 24 horas antes, para Empresa y Colaborador.

`cita.recordatorio_para` guarda el inicio para el que ya se avisó: una reprogramación cambia
`fecha_inicio` y la cita vuelve a ser elegible. `SKIP LOCKED` evita que dos procesos avisen la
misma cita; la clave de Empresa incluye el inicio, así un reintento no duplica la bandeja.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.collaborators.notification_schemas import CollaboratorNotificationCategory
from app.modules.collaborators.notifications import create_collaborator_notification
from app.modules.notifications.events import create_company_notification

REMINDER_WINDOW = timedelta(hours=24)

_DUE_APPOINTMENTS = text(
    "SELECT appointment.cita_id,appointment.solicitud_contacto_id,appointment.colaborador_id,"
    "appointment.fecha_inicio,appointment.zona_horaria,request.empresa_id,"
    "company.usuario_id AS company_user_id,"
    "COALESCE(company.nombre_comercial,company.razon_social,'Una empresa') AS empresa,"
    "person.nombres||' '||person.apellidos AS profesional,"
    "COALESCE(service.nombre,'tu cita') AS servicio "
    "FROM public.cita appointment "
    "JOIN public.solicitud_contacto request USING (solicitud_contacto_id) "
    "JOIN public.empresa company ON company.empresa_id=request.empresa_id "
    "JOIN public.colaborador professional "
    "ON professional.colaborador_id=appointment.colaborador_id "
    "JOIN public.usuario person ON person.usuario_id=professional.usuario_id "
    "LEFT JOIN public.servicio_profesional service ON service.servicio_id=request.servicio_id "
    "WHERE appointment.estado IN ('PROGRAMADA','CONFIRMADA') "
    "AND appointment.fecha_inicio>:now AND appointment.fecha_inicio<=:until "
    "AND appointment.recordatorio_para IS DISTINCT FROM appointment.fecha_inicio "
    "ORDER BY appointment.fecha_inicio LIMIT 100 "
    "FOR UPDATE OF appointment SKIP LOCKED"
)
_MARK_SENT = text("UPDATE public.cita SET recordatorio_para=fecha_inicio WHERE cita_id=:id")


def _local_start(start: datetime, zone: str) -> str:
    try:
        local = start.astimezone(ZoneInfo(zone))
    except (KeyError, ValueError):
        local = start
    return local.strftime("%d/%m/%Y a las %H:%M")


async def send_due_appointment_reminders(session: AsyncSession, now: datetime) -> int:
    """Avisa a ambas partes de cada cita activa que empieza en las próximas 24 horas."""
    rows = (
        await session.execute(_DUE_APPOINTMENTS, {"now": now, "until": now + REMINDER_WINDOW})
    ).mappings()
    sent = 0
    for row in rows.all():
        when = _local_start(row["fecha_inicio"], row["zona_horaria"])
        request_id = row["solicitud_contacto_id"]
        dedupe_key = f"appointment:{row['cita_id']}:reminder:{row['fecha_inicio'].isoformat()}"
        await create_company_notification(
            session,
            company_id=row["empresa_id"],
            user_id=row["company_user_id"],
            dedupe_key=dedupe_key,
            tipo="APPOINTMENT_REMINDER",
            title="Tu cita es pronto",
            message=f"Tu cita de {row['servicio']} con {row['profesional']} es el {when}.",
            destination=f"/app/marketplace/solicitudes/{request_id}",
        )
        await create_collaborator_notification(
            session,
            collaborator_id=row["colaborador_id"],
            category=CollaboratorNotificationCategory.APPOINTMENT_REMINDER,
            title="Tienes una cita pronto",
            message=f"Tu cita de {row['servicio']} con {row['empresa']} es el {when}.",
            priority="ALTA",
            destination=f"/app/solicitudes/{request_id}",
            dedupe_key=dedupe_key,
        )
        await session.execute(_MARK_SENT, {"id": row["cita_id"]})
        sent += 1
    return sent
