"""Bilateral appointment rescheduling for company and collaborator accounts."""

from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.marketplace.availability import lock_marketplace_date
from app.modules.marketplace.company_requests import _company_scope
from app.modules.marketplace.request_events import RequestEvent, notify_request_event
from app.modules.marketplace.schemas import (
    MarketplaceRescheduleDecisionRequest,
    MarketplaceRescheduleProposal,
    MarketplaceRescheduleProposalRequest,
)

Party = Literal["EMPRESA", "COLABORADOR"]


async def _scope(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID | None,
    active_company_id: UUID | None = None,
    party: Party,
    collaborator_id: UUID | None,
) -> UUID:
    if party == "EMPRESA":
        if session_id is None:
            raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
        return await _company_scope(
            session, user_id=user_id, session_id=session_id, active_company_id=active_company_id
        )
    if collaborator_id is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    return collaborator_id


def _proposal_response(row: Any, *, viewer_user_id: UUID) -> MarketplaceRescheduleProposal:
    return MarketplaceRescheduleProposal(
        id=row["reprogramacion_id"],
        fecha_inicio=row["fecha_inicio"],
        fecha_fin=row["fecha_fin"],
        zona_horaria=row["zona_horaria"],
        motivo=row["motivo"],
        estado=row["estado"],
        propuesta_por_mi=row["propuesto_por_usuario_id"] == viewer_user_id,
    )


async def _request_for_party(
    session: AsyncSession,
    *,
    request_id: UUID,
    owner_id: UUID,
    party: Party,
    lock: bool,
) -> Any:
    request_lock = " FOR UPDATE OF request" if lock else ""
    return (
        (
            await session.execute(
                text(
                    "SELECT request.solicitud_contacto_id,request.estado,"
                    "request.contacto_liberado_at,request.colaborador_id,"
                    "request.fecha_slot_inicio,request.fecha_slot_fin,"
                    "appointment.cita_id,appointment.estado AS cita_estado,"
                    "appointment.fecha_inicio AS cita_inicio,appointment.fecha_fin AS cita_fin,"
                    "appointment.zona_horaria,appointment.modalidad::text AS modalidad "
                    "FROM public.solicitud_contacto request "
                    "LEFT JOIN public.cita appointment "
                    "ON appointment.solicitud_contacto_id=request.solicitud_contacto_id "
                    "WHERE ((:party='EMPRESA' AND request.empresa_id=:owner_id) OR "
                    "(:party='COLABORADOR' AND request.colaborador_id=:owner_id)) "
                    "AND request.solicitud_contacto_id=:request_id" + request_lock
                ),
                {"owner_id": owner_id, "request_id": request_id, "party": party},
            )
        )
        .mappings()
        .one_or_none()
    )


async def _lock_appointment(session: AsyncSession, appointment_id: UUID) -> None:
    await session.execute(
        text("SELECT cita_id FROM public.cita WHERE cita_id=:id FOR UPDATE"),
        {"id": appointment_id},
    )


def _local_slot(
    local_start: datetime, timezone_name: str, duration: timedelta
) -> tuple[datetime, datetime, date, time, time]:
    if local_start.tzinfo is not None and local_start.utcoffset() is not None:
        raise UnprocessableError(
            "MARKETPLACE_RESCHEDULE_LOCAL_TIME_REQUIRED",
            "Indica la nueva fecha y hora según la zona horaria de la cita.",
        )
    try:
        timezone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError as error:
        raise UnprocessableError(
            "MARKETPLACE_APPOINTMENT_TIMEZONE_INVALID",
            "No podemos interpretar la zona horaria guardada para esta cita.",
        ) from error

    aware_start = local_start.replace(tzinfo=timezone, fold=0)
    start_utc = aware_start.astimezone(UTC)
    round_trip = start_utc.astimezone(timezone).replace(tzinfo=None)
    if round_trip != local_start:
        raise UnprocessableError(
            "MARKETPLACE_RESCHEDULE_LOCAL_TIME_INVALID",
            "Ese horario no existe por el cambio de hora. Elige otra hora local.",
        )
    end_utc = start_utc + duration
    local_end = end_utc.astimezone(timezone)
    if (
        local_end.date() != local_start.date()
        or local_end.time().replace(tzinfo=None) <= local_start.time()
    ):
        raise UnprocessableError(
            "MARKETPLACE_RESCHEDULE_CROSSES_DAY",
            "La cita debe terminar el mismo día dentro del horario disponible.",
        )
    return (
        start_utc,
        end_utc,
        local_start.date(),
        local_start.time(),
        local_end.time().replace(tzinfo=None),
    )


async def _require_available_slot(
    session: AsyncSession,
    *,
    collaborator_id: UUID,
    request_id: UUID,
    appointment_id: UUID,
    modality: str,
    start_utc: datetime,
    end_utc: datetime,
    local_date: date,
    local_start: time,
    local_end: time,
) -> None:
    schedule = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.horario_disponibilidad "
            "WHERE colaborador_id=:collaborator_id AND activo=true "
            "AND dia_semana=:weekday AND modalidad::text IN (:modality,'AMBAS') "
            "AND hora_inicio<=:local_start AND hora_fin>=:local_end)"
        ),
        {
            "collaborator_id": collaborator_id,
            "weekday": local_date.isoweekday(),
            "modality": modality,
            "local_start": local_start,
            "local_end": local_end,
        },
    )
    if not schedule:
        raise ConflictError(
            "MARKETPLACE_RESCHEDULE_OUTSIDE_AVAILABILITY",
            "El nuevo horario no coincide con la disponibilidad actual del profesional.",
        )

    occupied = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.cita appointment "
            "WHERE appointment.colaborador_id=:collaborator_id "
            "AND appointment.cita_id<>:appointment_id AND appointment.estado<>'CANCELADA' "
            "AND appointment.fecha_inicio<:end_utc AND appointment.fecha_fin>:start_utc) "
            "OR EXISTS(SELECT 1 FROM public.solicitud_contacto other "
            "WHERE other.colaborador_id=:collaborator_id "
            "AND other.solicitud_contacto_id<>:request_id "
            "AND other.fecha_slot_inicio<:end_utc AND other.fecha_slot_fin>:start_utc "
            "AND ((other.estado='PENDIENTE_PAGO' AND other.hold_expira_at>clock_timestamp()) "
            "OR (other.estado='ENVIADA' AND COALESCE(other.respuesta_expira_at,"
            "other.created_at+interval '48 hours')>clock_timestamp() AND ("
            "other.monto_cotizado=0 OR EXISTS(SELECT 1 FROM public.pago payment "
            "WHERE payment.solicitud_contacto_id=other.solicitud_contacto_id "
            "AND payment.tipo_pago='CONTACTO_PROFESIONAL' AND payment.estado='APROBADO')))))"
        ),
        {
            "collaborator_id": collaborator_id,
            "appointment_id": appointment_id,
            "request_id": request_id,
            "start_utc": start_utc,
            "end_utc": end_utc,
        },
    )
    if occupied:
        raise ConflictError(
            "MARKETPLACE_RESCHEDULE_SLOT_UNAVAILABLE",
            "Ese horario ya está reservado. Elige otro que esté disponible.",
        )


async def create_reschedule_proposal(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID | None,
    active_company_id: UUID | None = None,
    request_id: UUID,
    party: Party,
    collaborator_id: UUID | None = None,
    payload: MarketplaceRescheduleProposalRequest,
) -> MarketplaceRescheduleProposal:
    owner_id = await _scope(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        party=party,
        collaborator_id=collaborator_id,
    )
    initial = await _request_for_party(
        session,
        request_id=request_id,
        owner_id=owner_id,
        party=party,
        lock=False,
    )
    if initial is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    if (
        initial["cita_id"] is None
        or initial["zona_horaria"] is None
        or initial["cita_inicio"] is None
    ):
        raise ConflictError(
            "MARKETPLACE_APPOINTMENT_NOT_RESCHEDULABLE",
            "Primero debe existir una cita confirmada para proponer otro horario.",
        )
    try:
        zone = ZoneInfo(initial["zona_horaria"])
    except ZoneInfoNotFoundError as error:
        raise UnprocessableError(
            "MARKETPLACE_APPOINTMENT_TIMEZONE_INVALID",
            "No podemos interpretar la zona horaria guardada para esta cita.",
        ) from error
    collaborator_id = initial["colaborador_id"]
    duration = initial["cita_fin"] - initial["cita_inicio"]
    start_utc, end_utc, local_date, local_start, local_end = _local_slot(
        payload.fecha_local, str(zone), duration
    )
    await lock_marketplace_date(
        session,
        collaborator_id=collaborator_id,
        booking_date=local_date,
    )
    row = await _request_for_party(
        session,
        request_id=request_id,
        owner_id=owner_id,
        party=party,
        lock=True,
    )
    if row is not None and row["cita_id"] is not None:
        await _lock_appointment(session, row["cita_id"])
    if (
        row is None
        or row["estado"] != "CONTACTO_LIBERADO"
        or row["contacto_liberado_at"] is None
        or row["cita_estado"] != "CONFIRMADA"
        or row["cita_inicio"] <= datetime.now(UTC)
    ):
        raise ConflictError(
            "MARKETPLACE_APPOINTMENT_NOT_RESCHEDULABLE",
            "Solo puedes proponer un cambio para una cita confirmada que no haya comenzado.",
        )
    if start_utc <= datetime.now(UTC) or start_utc == row["cita_inicio"]:
        raise UnprocessableError(
            "MARKETPLACE_RESCHEDULE_TIME_INVALID",
            "Elige una fecha futura distinta al horario confirmado.",
        )
    pending = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.cita_reprogramacion "
            "WHERE cita_id=:appointment_id AND estado='PENDIENTE')"
        ),
        {"appointment_id": row["cita_id"]},
    )
    if pending:
        raise ConflictError(
            "MARKETPLACE_RESCHEDULE_PROPOSAL_PENDING",
            "Ya hay una propuesta pendiente. Espera la respuesta antes de crear otra.",
        )
    await _require_available_slot(
        session,
        collaborator_id=collaborator_id,
        request_id=request_id,
        appointment_id=row["cita_id"],
        modality=row["modalidad"],
        start_utc=start_utc,
        end_utc=end_utc,
        local_date=local_date,
        local_start=local_start,
        local_end=local_end,
    )
    proposal = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.cita_reprogramacion "
                    "(cita_id,propuesto_por_usuario_id,fecha_inicio,fecha_fin,zona_horaria,motivo) "
                    "VALUES (:appointment_id,:user_id,:start_utc,:end_utc,:timezone,:reason) "
                    "RETURNING reprogramacion_id,fecha_inicio,fecha_fin,zona_horaria,motivo,"
                    "estado,propuesto_por_usuario_id"
                ),
                {
                    "appointment_id": row["cita_id"],
                    "user_id": user_id,
                    "start_utc": start_utc,
                    "end_utc": end_utc,
                    "timezone": str(zone),
                    "reason": payload.motivo,
                },
            )
        )
        .mappings()
        .one()
    )
    await notify_request_event(
        session,
        request_id=request_id,
        event=RequestEvent.RESCHEDULE_PROPOSED,
        recipient="collaborator" if party == "EMPRESA" else "company",
        discriminator=str(proposal["reprogramacion_id"]),
    )
    return _proposal_response(proposal, viewer_user_id=user_id)


async def decide_reschedule_proposal(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID | None,
    active_company_id: UUID | None = None,
    request_id: UUID,
    proposal_id: UUID,
    party: Party,
    collaborator_id: UUID | None = None,
    payload: MarketplaceRescheduleDecisionRequest,
) -> MarketplaceRescheduleProposal:
    owner_id = await _scope(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        party=party,
        collaborator_id=collaborator_id,
    )
    initial = await _request_for_party(
        session,
        request_id=request_id,
        owner_id=owner_id,
        party=party,
        lock=False,
    )
    if initial is None or initial["cita_id"] is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    proposal_snapshot = (
        (
            await session.execute(
                text(
                    "SELECT reprogramacion_id,propuesto_por_usuario_id,fecha_inicio,fecha_fin,"
                    "zona_horaria,estado FROM public.cita_reprogramacion "
                    "WHERE reprogramacion_id=:proposal_id AND cita_id=:appointment_id"
                ),
                {"proposal_id": proposal_id, "appointment_id": initial["cita_id"]},
            )
        )
        .mappings()
        .one_or_none()
    )
    if proposal_snapshot is None:
        raise NotFoundError(
            "MARKETPLACE_RESCHEDULE_PROPOSAL_NOT_FOUND", "No encontramos esa propuesta."
        )
    if proposal_snapshot["propuesto_por_usuario_id"] == user_id:
        raise ConflictError(
            "MARKETPLACE_RESCHEDULE_SELF_RESPONSE",
            "La otra parte debe responder a tu propuesta.",
        )
    start_local = proposal_snapshot["fecha_inicio"].astimezone(
        ZoneInfo(proposal_snapshot["zona_horaria"])
    )
    await lock_marketplace_date(
        session,
        collaborator_id=initial["colaborador_id"],
        booking_date=start_local.date(),
    )
    current_request = await _request_for_party(
        session,
        request_id=request_id,
        owner_id=owner_id,
        party=party,
        lock=True,
    )
    if current_request is None or current_request["cita_id"] is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    await _lock_appointment(session, current_request["cita_id"])
    proposal = (
        (
            await session.execute(
                text(
                    "SELECT proposal.reprogramacion_id,proposal.propuesto_por_usuario_id,"
                    "proposal.fecha_inicio,proposal.fecha_fin,proposal.zona_horaria,"
                    "proposal.motivo,proposal.estado,appointment.cita_id,appointment.estado "
                    "AS cita_estado,appointment.fecha_inicio AS cita_inicio,"
                    "appointment.fecha_fin AS cita_fin,appointment.modalidad::text AS modalidad,"
                    "request.estado AS request_estado,request.contacto_liberado_at "
                    "FROM public.cita_reprogramacion proposal "
                    "JOIN public.cita appointment USING (cita_id) "
                    "JOIN public.solicitud_contacto request USING (solicitud_contacto_id) "
                    "WHERE proposal.reprogramacion_id=:proposal_id "
                    "AND request.solicitud_contacto_id=:request_id "
                    "AND ((:party='EMPRESA' AND request.empresa_id=:owner_id) OR "
                    "(:party='COLABORADOR' AND request.colaborador_id=:owner_id)) "
                    "FOR UPDATE OF proposal"
                ),
                {
                    "proposal_id": proposal_id,
                    "request_id": request_id,
                    "owner_id": owner_id,
                    "party": party,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if proposal is None:
        raise NotFoundError(
            "MARKETPLACE_RESCHEDULE_PROPOSAL_NOT_FOUND", "No encontramos esa propuesta."
        )
    if proposal["estado"] != "PENDIENTE":
        raise ConflictError(
            "MARKETPLACE_RESCHEDULE_ALREADY_RESOLVED",
            "Esta propuesta ya fue respondida o retirada.",
        )
    if not payload.aceptar:
        resolved = (
            (
                await session.execute(
                    text(
                        "UPDATE public.cita_reprogramacion SET estado='RECHAZADA',"
                        "resuelto_por_usuario_id=:user_id,resuelto_en=clock_timestamp() "
                        "WHERE reprogramacion_id=:proposal_id AND estado='PENDIENTE' "
                        "RETURNING reprogramacion_id,propuesto_por_usuario_id,fecha_inicio,"
                        "fecha_fin,zona_horaria,motivo,estado"
                    ),
                    {"user_id": user_id, "proposal_id": proposal_id},
                )
            )
            .mappings()
            .one()
        )
        await notify_request_event(
            session,
            request_id=request_id,
            event=RequestEvent.RESCHEDULE_REJECTED,
            recipient="company" if party == "COLABORADOR" else "collaborator",
            discriminator=str(proposal_id),
        )
        return _proposal_response(resolved, viewer_user_id=user_id)

    if (
        proposal["request_estado"] != "CONTACTO_LIBERADO"
        or proposal["contacto_liberado_at"] is None
        or proposal["cita_estado"] != "CONFIRMADA"
        or proposal["cita_inicio"] <= datetime.now(UTC)
        or proposal["fecha_inicio"] <= datetime.now(UTC)
    ):
        raise ConflictError(
            "MARKETPLACE_APPOINTMENT_NOT_RESCHEDULABLE",
            "La cita o la propuesta ya no admite cambios de horario.",
        )

    zone = ZoneInfo(proposal["zona_horaria"])
    new_local_start = proposal["fecha_inicio"].astimezone(zone)
    new_local_end = proposal["fecha_fin"].astimezone(zone)
    await _require_available_slot(
        session,
        collaborator_id=initial["colaborador_id"],
        request_id=request_id,
        appointment_id=proposal["cita_id"],
        modality=proposal["modalidad"],
        start_utc=proposal["fecha_inicio"],
        end_utc=proposal["fecha_fin"],
        local_date=new_local_start.date(),
        local_start=new_local_start.time().replace(tzinfo=None),
        local_end=new_local_end.time().replace(tzinfo=None),
    )
    await session.execute(
        text(
            "UPDATE public.cita SET fecha_inicio=:start,fecha_fin=:end,"
            "updated_at=clock_timestamp() "
            "WHERE cita_id=:appointment_id AND estado='CONFIRMADA'"
        ),
        {
            "start": proposal["fecha_inicio"],
            "end": proposal["fecha_fin"],
            "appointment_id": proposal["cita_id"],
        },
    )
    await session.execute(
        text(
            "UPDATE public.solicitud_contacto SET fecha_preferida=:local_date,"
            "hora_preferida=:local_time,fecha_slot_inicio=:start,fecha_slot_fin=:end,"
            "updated_at=clock_timestamp() WHERE solicitud_contacto_id=:request_id"
        ),
        {
            "local_date": new_local_start.date(),
            "local_time": new_local_start.time().replace(tzinfo=None),
            "start": proposal["fecha_inicio"],
            "end": proposal["fecha_fin"],
            "request_id": request_id,
        },
    )
    resolved = (
        (
            await session.execute(
                text(
                    "UPDATE public.cita_reprogramacion SET estado='ACEPTADA',"
                    "resuelto_por_usuario_id=:user_id,resuelto_en=clock_timestamp() "
                    "WHERE reprogramacion_id=:proposal_id AND estado='PENDIENTE' "
                    "RETURNING reprogramacion_id,propuesto_por_usuario_id,fecha_inicio,"
                    "fecha_fin,zona_horaria,motivo,estado"
                ),
                {"user_id": user_id, "proposal_id": proposal_id},
            )
        )
        .mappings()
        .one()
    )
    await notify_request_event(
        session,
        request_id=request_id,
        event=RequestEvent.RESCHEDULE_ACCEPTED,
        recipient="company" if party == "COLABORADOR" else "collaborator",
        discriminator=str(proposal_id),
    )
    return _proposal_response(resolved, viewer_user_id=user_id)


async def withdraw_reschedule_proposal(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID | None,
    active_company_id: UUID | None = None,
    request_id: UUID,
    proposal_id: UUID,
    party: Party,
    collaborator_id: UUID | None = None,
) -> MarketplaceRescheduleProposal:
    owner_id = await _scope(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        party=party,
        collaborator_id=collaborator_id,
    )
    request = await _request_for_party(
        session,
        request_id=request_id,
        owner_id=owner_id,
        party=party,
        lock=True,
    )
    if request is None or request["cita_id"] is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    await _lock_appointment(session, request["cita_id"])
    proposal = (
        (
            await session.execute(
                text(
                    "UPDATE public.cita_reprogramacion SET estado='RETIRADA',"
                    "resuelto_por_usuario_id=:user_id,resuelto_en=clock_timestamp() "
                    "WHERE reprogramacion_id=:proposal_id AND cita_id=:appointment_id "
                    "AND propuesto_por_usuario_id=:user_id AND estado='PENDIENTE' "
                    "RETURNING reprogramacion_id,propuesto_por_usuario_id,fecha_inicio,"
                    "fecha_fin,zona_horaria,motivo,estado"
                ),
                {
                    "user_id": user_id,
                    "proposal_id": proposal_id,
                    "appointment_id": request["cita_id"],
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if proposal is None:
        raise ConflictError(
            "MARKETPLACE_RESCHEDULE_NOT_WITHDRAWABLE",
            "Solo puedes retirar una propuesta tuya que siga pendiente.",
        )
    return _proposal_response(proposal, viewer_user_id=user_id)
