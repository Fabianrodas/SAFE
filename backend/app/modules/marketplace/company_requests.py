"""Read-only company request tracking with contact release enforced in projection."""

from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.modules.marketplace.refunds import refund_safe_mock_marketplace_payment
from app.modules.marketplace.request_events import RequestEvent, notify_request_event
from app.modules.marketplace.reservations import _active_company_id
from app.modules.marketplace.schemas import (
    MarketplaceCompanyRequest,
    MarketplaceCompanyRequestAppointment,
    MarketplaceCompanyRequestPayment,
    MarketplaceCompanyRequestsResponse,
    MarketplaceCompanyReview,
    MarketplaceProfessionalContact,
    MarketplaceRequestCancelRequest,
    MarketplaceRequestProfessional,
    MarketplaceRequestService,
    MarketplaceRequestState,
    MarketplaceRescheduleProposal,
)
from app.modules.marketplace.search import _require_marketplace_access

_CONTACT_RELEASE_STATES = ("CONTACTO_LIBERADO", "FINALIZADA")

_REQUEST_SELECT = """
SELECT request.solicitud_contacto_id, request.estado, request.fecha_preferida,
       request.hora_preferida, request.descripcion, request.monto_cotizado,
       request.hold_expira_at,
       request.hold_expira_at > clock_timestamp()
           AND request.estado = 'PENDIENTE_PAGO' AS hold_vigente,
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
       request.created_at, request.fecha_respuesta,request.respuesta_expira_at,
       request.motivo_rechazo,request.motivo_cancelacion,request.contacto_liberado_at,
       professional_user.usuario_id AS profesional_id,
       professional_user.nombres AS profesional_nombres,
       professional_user.apellidos AS profesional_apellidos,
       professional.profesion AS profesional_profesion,
       professional.area_especializacion AS profesional_area,
       professional.zona_horaria AS profesional_zona_horaria,
       service.servicio_id,
       COALESCE(request.servicio_nombre_cotizado,service.nombre) AS servicio_nombre,
       COALESCE(request.servicio_descripcion_cotizada,service.descripcion) AS servicio_descripcion,
       COALESCE(request.duracion_cotizada_minutos,service.duracion_estimada_minutos)
           AS servicio_duracion,
       COALESCE(request.modalidad_cotizada::text,service.modalidad::text) AS servicio_modalidad,
       payment.pago_id, payment.estado AS pago_estado, payment.monto AS pago_monto,
       payment.moneda AS pago_moneda, payment.proveedor AS pago_proveedor,
       payment.fecha_intento AS pago_fecha_intento,
       payment.fecha_confirmacion AS pago_fecha_confirmacion,
       payment.comision_porcentaje AS pago_comision_porcentaje,
       payment.comision AS pago_comision, payment.neto_profesional AS pago_neto,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.cita_id END AS cita_id,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.fecha_inicio END AS cita_fecha_inicio,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.fecha_fin END AS cita_fecha_fin,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.zona_horaria END AS cita_zona_horaria,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.modalidad::text END AS cita_modalidad,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.estado END AS cita_estado,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.enlace_reunion END AS cita_enlace_reunion,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN appointment.ubicacion END AS cita_ubicacion,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN professional_user.correo END AS profesional_correo,
       CASE WHEN request.contacto_liberado_at IS NOT NULL
                 OR request.estado IN ('CONTACTO_LIBERADO','FINALIZADA')
            THEN professional_user.telefono END AS profesional_telefono,
       CASE WHEN request.estado='FINALIZADA' THEN review.resena_id END AS review_id,
       CASE WHEN request.estado='FINALIZADA' THEN review.calificacion END AS review_calificacion,
       CASE WHEN request.estado='FINALIZADA' THEN review.comentario END AS review_comentario,
       CASE WHEN request.estado='FINALIZADA' THEN review.estado END AS review_estado,
       CASE WHEN request.estado='FINALIZADA' THEN review.created_at END AS review_created_at,
       proposal.reprogramacion_id AS propuesta_id,
       proposal.fecha_inicio AS propuesta_fecha_inicio,
       proposal.fecha_fin AS propuesta_fecha_fin,
       proposal.zona_horaria AS propuesta_zona_horaria,
       proposal.motivo AS propuesta_motivo,
       proposal.estado AS propuesta_estado,
       proposal.propuesto_por_usuario_id AS propuesta_usuario_id
FROM public.solicitud_contacto request
JOIN public.colaborador professional
  ON professional.colaborador_id=request.colaborador_id
JOIN public.usuario professional_user
  ON professional_user.usuario_id=professional.usuario_id
LEFT JOIN public.servicio_profesional service
  ON service.servicio_id=request.servicio_id
LEFT JOIN LATERAL (
    SELECT payment.* FROM public.pago payment
    WHERE payment.solicitud_contacto_id=request.solicitud_contacto_id
      AND payment.tipo_pago='CONTACTO_PROFESIONAL'
    ORDER BY payment.fecha_intento DESC,payment.pago_id DESC LIMIT 1
) payment ON true
LEFT JOIN public.cita appointment
  ON appointment.solicitud_contacto_id=request.solicitud_contacto_id
LEFT JOIN LATERAL (
    SELECT * FROM public.cita_reprogramacion pending
    WHERE pending.cita_id=appointment.cita_id AND pending.estado='PENDIENTE'
    LIMIT 1
) proposal ON true
LEFT JOIN public.resena_colaborador review
  ON review.solicitud_contacto_id=request.solicitud_contacto_id
"""


async def _company_scope(
    session: AsyncSession, *, user_id: UUID, session_id: UUID, active_company_id: UUID | None
) -> UUID:
    await _require_marketplace_access(session, user_id)
    return await _active_company_id(
        session, user_id=user_id, session_id=session_id, active_company_id=active_company_id
    )


def _request_projection(row: RowMapping, viewer_user_id: UUID) -> MarketplaceCompanyRequest:
    payment = None
    if row["pago_id"] is not None:
        payment = MarketplaceCompanyRequestPayment(
            id=row["pago_id"],
            estado=row["pago_estado"],
            monto=Decimal(row["pago_monto"]),
            moneda=row["pago_moneda"].strip(),
            proveedor=row["pago_proveedor"],
            fecha_intento=row["pago_fecha_intento"],
            fecha_confirmacion=row["pago_fecha_confirmacion"],
            comision_porcentaje=Decimal(row["pago_comision_porcentaje"]),
            comision=Decimal(row["pago_comision"]),
            neto_profesional=Decimal(row["pago_neto"]),
        )

    appointment = None
    if row["cita_id"] is not None:
        appointment = MarketplaceCompanyRequestAppointment(
            id=row["cita_id"],
            fecha_inicio=row["cita_fecha_inicio"],
            fecha_fin=row["cita_fecha_fin"],
            zona_horaria=row["cita_zona_horaria"],
            modalidad=row["cita_modalidad"],
            estado=row["cita_estado"],
            enlace_reunion=row["cita_enlace_reunion"],
            ubicacion=row["cita_ubicacion"],
            reprogramacion_pendiente=(
                MarketplaceRescheduleProposal(
                    id=row["propuesta_id"],
                    fecha_inicio=row["propuesta_fecha_inicio"],
                    fecha_fin=row["propuesta_fecha_fin"],
                    zona_horaria=row["propuesta_zona_horaria"],
                    motivo=row["propuesta_motivo"],
                    estado=row["propuesta_estado"],
                    propuesta_por_mi=row["propuesta_usuario_id"] == viewer_user_id,
                )
                if row["propuesta_id"] is not None
                else None
            ),
        )

    contact = None
    if row["estado"] in _CONTACT_RELEASE_STATES or row["contacto_liberado_at"] is not None:
        contact = MarketplaceProfessionalContact(
            correo=row["profesional_correo"],
            telefono=row["profesional_telefono"],
        )

    review = None
    if row["review_id"] is not None:
        review = MarketplaceCompanyReview(
            id=row["review_id"],
            calificacion=row["review_calificacion"],
            comentario=row["review_comentario"],
            estado=row["review_estado"],
            created_at=row["review_created_at"],
        )

    return MarketplaceCompanyRequest(
        id=row["solicitud_contacto_id"],
        estado=row["estado"],
        fecha_preferida=row["fecha_preferida"],
        hora_preferida=row["hora_preferida"],
        descripcion=row["descripcion"],
        monto_cotizado=(None if row["monto_cotizado"] is None else Decimal(row["monto_cotizado"])),
        moneda="USD",
        hold_expira_at=row["hold_expira_at"],
        respuesta_expira_at=row["respuesta_expira_at"],
        hold_vigente=bool(row["hold_vigente"]),
        conflicto_horario=bool(row["conflicto_horario"]),
        created_at=row["created_at"],
        fecha_respuesta=row["fecha_respuesta"],
        motivo_rechazo=row["motivo_rechazo"],
        motivo_cancelacion=row["motivo_cancelacion"],
        contacto_liberado_at=row["contacto_liberado_at"],
        profesional=MarketplaceRequestProfessional(
            id=row["profesional_id"],
            nombres=row["profesional_nombres"],
            apellidos=row["profesional_apellidos"],
            profesion=row["profesional_profesion"],
            area_especializacion=row["profesional_area"],
            zona_horaria=row["profesional_zona_horaria"],
        ),
        servicio=MarketplaceRequestService(
            id=row["servicio_id"],
            nombre=row["servicio_nombre"],
            descripcion=row["servicio_descripcion"],
            duracion_estimada_minutos=row["servicio_duracion"],
            modalidad=row["servicio_modalidad"],
        ),
        pago=payment,
        cita=appointment,
        contacto_profesional=contact,
        resena=review,
    )


async def _get_company_request_row(
    session: AsyncSession,
    *,
    company_id: UUID,
    request_id: UUID,
) -> RowMapping | None:
    result = await session.execute(
        text(
            _REQUEST_SELECT
            + " WHERE request.empresa_id=:company_id "
            + "AND request.solicitud_contacto_id=:request_id"
        ),
        {"company_id": company_id, "request_id": request_id},
    )
    return result.mappings().one_or_none()


async def list_company_marketplace_requests(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    state: MarketplaceRequestState | None,
    page: int,
    page_size: int,
) -> MarketplaceCompanyRequestsResponse:
    company_id = await _company_scope(
        session, user_id=user_id, session_id=session_id, active_company_id=active_company_id
    )
    params: dict[str, object] = {
        "company_id": company_id,
        "limit": page_size,
        "offset": (page - 1) * page_size,
        "state": state,
    }

    total = int(
        await session.scalar(
            text(
                "SELECT count(*) FROM public.solicitud_contacto request "
                "WHERE request.empresa_id=:company_id "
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
                + " WHERE request.empresa_id=:company_id "
                + "AND (CAST(:state AS varchar) IS NULL "
                + "OR request.estado=CAST(:state AS varchar)) "
                + " ORDER BY request.created_at DESC,request.solicitud_contacto_id DESC "
                + "LIMIT :limit OFFSET :offset"
            ),
            params,
        )
    ).mappings()
    return MarketplaceCompanyRequestsResponse(
        items=[_request_projection(row, user_id) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size,
    )


async def get_company_marketplace_request(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    request_id: UUID,
) -> MarketplaceCompanyRequest:
    company_id = await _company_scope(
        session, user_id=user_id, session_id=session_id, active_company_id=active_company_id
    )
    row = await _get_company_request_row(session, company_id=company_id, request_id=request_id)
    if row is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    return _request_projection(row, user_id)


async def cancel_company_marketplace_request(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    request_id: UUID,
    payload: MarketplaceRequestCancelRequest,
    environment: str,
) -> MarketplaceCompanyRequest:
    company_id = await _company_scope(
        session, user_id=user_id, session_id=session_id, active_company_id=active_company_id
    )
    initial = (
        (
            await session.execute(
                text(
                    "SELECT estado,colaborador_id FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=:request_id AND empresa_id=:company_id"
                ),
                {"request_id": request_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if initial is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")

    payments = (
        (
            await session.execute(
                text(
                    "SELECT pago_id,estado FROM public.pago "
                    "WHERE solicitud_contacto_id=:request_id "
                    "AND tipo_pago='CONTACTO_PROFESIONAL' ORDER BY pago_id FOR UPDATE"
                ),
                {"request_id": request_id},
            )
        )
        .mappings()
        .all()
    )
    request = (
        (
            await session.execute(
                text(
                    "SELECT estado,contacto_liberado_at FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=:request_id AND empresa_id=:company_id "
                    "FOR UPDATE"
                ),
                {"request_id": request_id, "company_id": company_id},
            )
        )
        .mappings()
        .one()
    )
    released = request["contacto_liberado_at"] is not None
    allowed_states = ("CONTACTO_LIBERADO",) if released else ("PENDIENTE_PAGO", "ENVIADA")
    if request["estado"] not in allowed_states:
        raise ConflictError(
            "MARKETPLACE_REQUEST_NOT_CANCELLABLE",
            "Esta solicitud ya no se puede cancelar porque su estado cambió.",
        )

    if released:
        appointment = (
            (
                await session.execute(
                    text(
                        "SELECT cita_id,estado,fecha_inicio FROM public.cita "
                        "WHERE solicitud_contacto_id=:request_id FOR UPDATE"
                    ),
                    {"request_id": request_id},
                )
            )
            .mappings()
            .one_or_none()
        )
        if (
            appointment is None
            or appointment["estado"] != "CONFIRMADA"
            or appointment["fecha_inicio"] <= datetime.now(UTC)
        ):
            raise ConflictError(
                "MARKETPLACE_APPOINTMENT_NOT_CANCELLABLE",
                "Solo puedes cancelar una cita confirmada que todavía no ha comenzado.",
            )
        await session.execute(
            text(
                "UPDATE public.cita SET estado='CANCELADA',motivo_cancelacion=:reason,"
                "cancelado_por_usuario_id=:user_id,cancelada_en=clock_timestamp(),"
                "updated_at=clock_timestamp() WHERE cita_id=:appointment_id "
                "AND estado='CONFIRMADA'"
            ),
            {
                "reason": payload.motivo,
                "user_id": user_id,
                "appointment_id": appointment["cita_id"],
            },
        )
        await session.execute(
            text(
                "UPDATE public.cita_reprogramacion SET estado='RECHAZADA',"
                "resuelto_por_usuario_id=:user_id,resuelto_en=clock_timestamp() "
                "WHERE cita_id=:appointment_id AND estado='PENDIENTE'"
            ),
            {"user_id": user_id, "appointment_id": appointment["cita_id"]},
        )
    else:
        approved = [payment for payment in payments if payment["estado"] == "APROBADO"]
        if len(approved) > 1:
            raise ConflictError(
                "MARKETPLACE_PAYMENT_REQUIRES_MANUAL_REVIEW",
                "No podemos cancelar hasta resolver los pagos asociados con el equipo SAFE.",
            )
        if approved:
            await refund_safe_mock_marketplace_payment(
                session,
                payment_id=approved[0]["pago_id"],
                request_id=request_id,
                environment=environment,
                reason="Reembolso simulado SAFE_MOCK por cancelación de la empresa",
            )

    cancelled = await session.scalar(
        text(
            "UPDATE public.solicitud_contacto SET estado='CANCELADA',"
            "motivo_cancelacion=:reason,cancelada_por_usuario_id=:user_id,"
            "cancelada_en=clock_timestamp(),fecha_respuesta=COALESCE(fecha_respuesta,"
            "clock_timestamp()),updated_at=clock_timestamp() "
            "WHERE solicitud_contacto_id=:request_id AND empresa_id=:company_id "
            "AND estado=ANY(CAST(:allowed_states AS text[])) "
            "RETURNING solicitud_contacto_id"
        ),
        {
            "reason": payload.motivo,
            "user_id": user_id,
            "request_id": request_id,
            "company_id": company_id,
            "allowed_states": list(allowed_states),
        },
    )
    if cancelled is None:
        raise ConflictError(
            "MARKETPLACE_REQUEST_NOT_CANCELLABLE",
            "La solicitud cambió mientras se procesaba la cancelación. "
            "Recarga e inténtalo de nuevo.",
        )
    await notify_request_event(
        session,
        request_id=request_id,
        event=RequestEvent.REQUEST_CANCELLED_BY_COMPANY,
        recipient="collaborator",
    )
    row = await _get_company_request_row(session, company_id=company_id, request_id=request_id)
    if row is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    return _request_projection(row, user_id)
