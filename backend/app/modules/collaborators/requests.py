"""Owner-scoped collaborator request reads with contact release by persisted state."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.modules.collaborators.profile import _require_own_profile
from app.modules.collaborators.request_schemas import (
    CollaboratorRequest,
    CollaboratorRequestAppointment,
    CollaboratorRequestCompany,
    CollaboratorRequestContact,
    CollaboratorRequestService,
    CollaboratorRequestsResponse,
    CollaboratorRequestState,
)

_CONTACT_RELEASE_STATES = ("CONTACTO_LIBERADO", "FINALIZADA")
_VISIBLE_REQUEST_STATES = (
    "ENVIADA",
    "ACEPTADA",
    "RECHAZADA",
    "CONTACTO_LIBERADO",
    "FINALIZADA",
)
_REQUEST_FILTER = (
    "request.colaborador_id=:collaborator_id "
    "AND request.estado=ANY(CAST(:visible_states AS text[])) "
    "AND (CAST(:state AS varchar) IS NULL OR request.estado=CAST(:state AS varchar))"
)

_REQUEST_SELECT = """
SELECT request.solicitud_contacto_id AS id,
       request.estado::text AS estado,
       request.fecha_preferida, request.hora_preferida, request.descripcion,
       request.monto_cotizado, request.created_at,
       request.fecha_respuesta, request.motivo_rechazo, request.contacto_liberado_at,
       (request.estado IN ('ENVIADA','ACEPTADA') AND (
           EXISTS (
               SELECT 1 FROM public.cita conflicting_appointment
               WHERE conflicting_appointment.colaborador_id=request.colaborador_id
                 AND conflicting_appointment.solicitud_contacto_id<>request.solicitud_contacto_id
                 AND conflicting_appointment.estado<>'CANCELADA'
                 AND conflicting_appointment.fecha_inicio<request.fecha_slot_fin
                 AND conflicting_appointment.fecha_fin>request.fecha_slot_inicio
           ) OR EXISTS (
               SELECT 1 FROM public.solicitud_contacto conflicting_request
               WHERE conflicting_request.colaborador_id=request.colaborador_id
                 AND conflicting_request.solicitud_contacto_id<>request.solicitud_contacto_id
                 AND conflicting_request.fecha_slot_inicio<request.fecha_slot_fin
                 AND conflicting_request.fecha_slot_fin>request.fecha_slot_inicio
                 AND (
                     (conflicting_request.estado='PENDIENTE_PAGO'
                      AND conflicting_request.hold_expira_at>clock_timestamp())
                     OR (conflicting_request.estado IN ('ENVIADA','ACEPTADA') AND (
                         conflicting_request.monto_cotizado=0 OR EXISTS (
                         SELECT 1 FROM public.pago conflicting_payment
                         WHERE conflicting_payment.solicitud_contacto_id=
                               conflicting_request.solicitud_contacto_id
                           AND conflicting_payment.tipo_pago='CONTACTO_PROFESIONAL'
                           AND conflicting_payment.estado='APROBADO'
                     )))
                 )
           )
       )) AS conflicto_horario,
       COALESCE(NULLIF(company.nombre_comercial,''),company.razon_social,'Empresa')
           AS empresa_nombre,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN company.correo_empresarial END AS empresa_correo,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN company.telefono_empresarial END AS empresa_telefono,
       service.servicio_id AS servicio_id,
       COALESCE(request.servicio_nombre_cotizado,service.nombre) AS servicio_nombre,
       COALESCE(request.servicio_descripcion_cotizada,service.descripcion) AS servicio_descripcion,
       COALESCE(request.duracion_cotizada_minutos,service.duracion_estimada_minutos)
           AS servicio_duracion,
       COALESCE(request.modalidad_cotizada::text,service.modalidad::text) AS servicio_modalidad,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.cita_id END AS cita_id,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.fecha_inicio END AS cita_fecha_inicio,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.fecha_fin END AS cita_fecha_fin,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.zona_horaria END AS cita_zona_horaria,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.modalidad::text END AS cita_modalidad,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.estado END AS cita_estado,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.enlace_reunion END AS cita_enlace_reunion,
       CASE WHEN request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.ubicacion END AS cita_ubicacion
FROM public.solicitud_contacto request
JOIN public.empresa company ON company.empresa_id=request.empresa_id
LEFT JOIN public.servicio_profesional service
  ON service.servicio_id=request.servicio_id
LEFT JOIN public.cita appointment
  ON appointment.solicitud_contacto_id=request.solicitud_contacto_id
 AND appointment.colaborador_id=request.colaborador_id
"""


def _project_request(row: RowMapping) -> CollaboratorRequest:
    state = row["estado"]
    contact = None
    if state in _CONTACT_RELEASE_STATES:
        contact = CollaboratorRequestContact(
            correo=row["empresa_correo"],
            telefono=row["empresa_telefono"],
        )
    appointment = None
    if row["cita_id"] is not None:
        appointment = CollaboratorRequestAppointment(
            id=row["cita_id"],
            fecha_inicio=row["cita_fecha_inicio"],
            fecha_fin=row["cita_fecha_fin"],
            zona_horaria=row["cita_zona_horaria"],
            modalidad=row["cita_modalidad"],
            estado=row["cita_estado"],
            enlace_reunion=row["cita_enlace_reunion"],
            ubicacion=row["cita_ubicacion"],
        )

    return CollaboratorRequest(
        id=row["id"],
        estado=state,
        fecha_preferida=row["fecha_preferida"],
        hora_preferida=row["hora_preferida"],
        descripcion=row["descripcion"],
        monto_cotizado=row["monto_cotizado"],
        moneda="USD",
        created_at=row["created_at"],
        fecha_respuesta=row["fecha_respuesta"],
        motivo_rechazo=row["motivo_rechazo"],
        contacto_liberado_at=row["contacto_liberado_at"],
        conflicto_horario=bool(row["conflicto_horario"]),
        empresa=CollaboratorRequestCompany(
            nombre=row["empresa_nombre"],
            contacto=contact,
        ),
        servicio=CollaboratorRequestService(
            id=row["servicio_id"],
            nombre=row["servicio_nombre"],
            descripcion=row["servicio_descripcion"],
            duracion_estimada_minutos=row["servicio_duracion"],
            modalidad=row["servicio_modalidad"],
        ),
        cita=appointment,
    )


async def list_own_requests(
    session: AsyncSession,
    user_id: UUID,
    *,
    state: CollaboratorRequestState | None,
    page: int,
    page_size: int,
) -> CollaboratorRequestsResponse:
    profile = await _require_own_profile(session, user_id)
    collaborator_id = profile["id"]
    params: dict[str, object] = {
        "collaborator_id": collaborator_id,
        "state": state,
        "limit": page_size,
        "offset": (page - 1) * page_size,
        "visible_states": list(_VISIBLE_REQUEST_STATES),
    }
    total = int(
        await session.scalar(
            text(
                "SELECT count(*) FROM public.solicitud_contacto request "
                "WHERE request.colaborador_id=:collaborator_id "
                "AND request.estado=ANY(CAST(:visible_states AS text[])) "
                "AND (CAST(:state AS varchar) IS NULL "
                "OR request.estado=CAST(:state AS varchar))"
            ),
            params,
        )
        or 0
    )
    rows = (
        await session.execute(
            text(
                _REQUEST_SELECT
                + " WHERE "
                + _REQUEST_FILTER
                + " "
                + "ORDER BY request.created_at DESC,request.solicitud_contacto_id DESC "
                + "LIMIT :limit OFFSET :offset"
            ),
            params,
        )
    ).mappings()
    return CollaboratorRequestsResponse(
        items=[_project_request(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size,
    )


async def get_own_request(
    session: AsyncSession, user_id: UUID, request_id: UUID
) -> CollaboratorRequest:
    profile = await _require_own_profile(session, user_id)
    row = (
        (
            await session.execute(
                text(
                    _REQUEST_SELECT
                    + " WHERE request.colaborador_id=:collaborator_id "
                    + "AND request.solicitud_contacto_id=:request_id "
                    + "AND request.estado=ANY(CAST(:visible_states AS text[]))"
                ),
                {
                    "collaborator_id": profile["id"],
                    "request_id": request_id,
                    "visible_states": list(_VISIBLE_REQUEST_STATES),
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("COLLABORATOR_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    return _project_request(row)
