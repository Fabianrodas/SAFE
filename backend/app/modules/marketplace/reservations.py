"""Create idempotent reservation intents that temporarily reserve a public slot."""

import hashlib
import json
from datetime import UTC, datetime, timedelta
from typing import cast
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnprocessableError
from app.modules.marketplace.availability import lock_marketplace_date
from app.modules.marketplace.profiles import (
    _public_profile_row,
    get_marketplace_availability,
)
from app.modules.marketplace.schemas import (
    MarketplaceReservationRequest,
    MarketplaceReservationResponse,
)
from app.modules.marketplace.search import _require_marketplace_access
from app.modules.notifications.collaborator import create_collaborator_notification
from app.modules.notifications.collaborator_schemas import CollaboratorNotificationCategory

RESERVATION_HOLD_MINUTES = 10


def _request_fingerprint(
    professional_id: UUID,
    request: MarketplaceReservationRequest,
) -> str:
    canonical = json.dumps(
        {
            "professional_id": str(professional_id),
            "service_id": str(request.servicio_id),
            "date": request.fecha_preferida.isoformat(),
            "time": request.hora_preferida.strftime("%H:%M"),
            "description": request.descripcion,
        },
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def _active_company_id(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
) -> UUID:
    company_id = cast(
        UUID | None,
        await session.scalar(
            text(
                "SELECT company.empresa_id FROM public.sesion_usuario active "
                "JOIN public.empresa company "
                "ON company.empresa_id=:active_company_id "
                "AND company.usuario_id=active.usuario_id AND company.estado='ACTIVA' "
                "WHERE active.sesion_id=:session_id AND active.usuario_id=:user_id "
                "AND active.revocada=false AND active.fecha_cierre IS NULL "
                "AND active.fecha_expiracion>now()"
            ),
            {"session_id": session_id, "user_id": user_id, "active_company_id": active_company_id},
        ),
    )
    if company_id is None:
        raise ForbiddenError(
            "MARKETPLACE_ACTIVE_COMPANY_REQUIRED",
            "Selecciona una empresa activa para solicitar el servicio.",
        )
    return company_id


def _reservation_response(row: RowMapping) -> MarketplaceReservationResponse:
    return MarketplaceReservationResponse.model_validate(
        {
            "id": row["solicitud_contacto_id"],
            "servicio_id": row["servicio_id"],
            "estado": row["estado"],
            "fecha_preferida": row["fecha_preferida"],
            "hora_preferida": row["hora_preferida"],
            "descripcion": row["descripcion"],
            "monto_cotizado": row["monto_cotizado"],
            "moneda": "USD",
            "nombre_servicio": row["servicio_nombre_cotizado"],
            "descripcion_servicio": row["servicio_descripcion_cotizada"],
            "duracion_estimada_minutos": row["duracion_cotizada_minutos"],
            "modalidad": row["modalidad_cotizada"],
            "zona_horaria": row["zona_horaria_cotizada"],
            "hold_expira_at": row["hold_expira_at"],
            "created_at": row["created_at"],
        }
    )


async def create_marketplace_reservation(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    professional_id: UUID,
    request: MarketplaceReservationRequest,
    idempotency_key: str,
) -> MarketplaceReservationResponse:
    await _require_marketplace_access(session, user_id)
    company_id = await _active_company_id(
        session, user_id=user_id, session_id=session_id, active_company_id=active_company_id
    )
    request_hash = _request_fingerprint(professional_id, request)

    # The first lock makes a retry safe even if it changes the requested date.
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"marketplace-idempotency:{company_id}:{idempotency_key}"},
    )
    previous = (
        (
            await session.execute(
                text(
                    "SELECT solicitud_contacto_id,servicio_id,estado,fecha_preferida,"
                    "hora_preferida,descripcion,monto_cotizado,hold_expira_at,created_at,"
                    "servicio_nombre_cotizado,servicio_descripcion_cotizada,"
                    "duracion_cotizada_minutos,modalidad_cotizada::text AS modalidad_cotizada,"
                    "zona_horaria_cotizada,hash_solicitud FROM public.solicitud_contacto "
                    "WHERE empresa_id=:company_id AND clave_idempotencia=:idempotency_key"
                ),
                {"company_id": company_id, "idempotency_key": idempotency_key},
            )
        )
        .mappings()
        .one_or_none()
    )
    if previous is not None:
        if previous["hash_solicitud"] != request_hash:
            raise ConflictError(
                "MARKETPLACE_IDEMPOTENCY_KEY_REUSED",
                "La clave de esta solicitud ya se utilizó con otros datos.",
            )
        return _reservation_response(previous)

    await session.execute(
        text("SELECT colaborador_id FROM public.colaborador WHERE colaborador_id=:id FOR SHARE"),
        {"id": professional_id},
    )
    profile = await _public_profile_row(session, user_id, professional_id)
    timezone_name = str(profile["zona_horaria"] or "America/Guayaquil")
    try:
        timezone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError as error:
        raise UnprocessableError(
            "MARKETPLACE_TIMEZONE_INVALID",
            "La zona horaria de este perfil no es válida.",
        ) from error

    now = datetime.now(UTC)
    first_date = now.astimezone(timezone).date() + timedelta(days=1)
    last_date = first_date + timedelta(days=29)
    if not first_date <= request.fecha_preferida <= last_date:
        raise UnprocessableError(
            "MARKETPLACE_RESERVATION_DATE_OUT_OF_RANGE",
            "Elige una fecha dentro de los próximos 30 días disponibles.",
        )

    # Serialize all requests for this collaborator and local date, then re-read
    # availability while holding the transaction lock to close the race window.
    await lock_marketplace_date(
        session, collaborator_id=professional_id, booking_date=request.fecha_preferida
    )
    service = (
        (
            await session.execute(
                text(
                    "SELECT nombre,descripcion,duracion_estimada_minutos,tarifa_referencial,"
                    "modalidad::text AS modalidad "
                    "FROM public.servicio_profesional WHERE servicio_id=:service_id "
                    "AND colaborador_id=:professional_id AND activo "
                    "AND modalidad IN ('VIRTUAL','PRESENCIAL') FOR SHARE"
                ),
                {"service_id": request.servicio_id, "professional_id": professional_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if service is None:
        raise NotFoundError("MARKETPLACE_SERVICE_NOT_FOUND", "No encontramos este servicio activo.")
    if service["duracion_estimada_minutos"] is None:
        raise UnprocessableError(
            "MARKETPLACE_SERVICE_DURATION_REQUIRED",
            "Este servicio aún no tiene una duración que permita reservarlo.",
        )

    availability = await get_marketplace_availability(
        session,
        user_id,
        professional_id,
        request.servicio_id,
        start_date=request.fecha_preferida,
        days=1,
    )
    chosen_slot = next(
        (
            slot
            for day in availability.dias
            if day.fecha == request.fecha_preferida
            for slot in day.slots
            if slot.hora_inicio == request.hora_preferida and not slot.ocupado
        ),
        None,
    )
    if chosen_slot is None:
        raise ConflictError(
            "MARKETPLACE_SLOT_UNAVAILABLE",
            "Ese horario dejó de estar disponible. Elige otro horario.",
        )

    expected_end = (
        datetime.combine(request.fecha_preferida, request.hora_preferida)
        + timedelta(minutes=service["duracion_estimada_minutos"])
    ).time()
    if expected_end != chosen_slot.hora_fin:
        raise ConflictError(
            "MARKETPLACE_SLOT_UNAVAILABLE",
            "La duración del servicio cambió. Elige otro horario.",
        )

    local_start = datetime.combine(request.fecha_preferida, request.hora_preferida).replace(
        tzinfo=timezone
    )
    slot_start = local_start.astimezone(UTC)
    slot_end = slot_start + timedelta(minutes=service["duracion_estimada_minutos"])
    row = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.solicitud_contacto "
                    "(empresa_id,colaborador_id,servicio_id,fecha_preferida,hora_preferida,"
                    "descripcion,estado,fecha_slot_inicio,fecha_slot_fin,monto_cotizado,"
                    "servicio_nombre_cotizado,servicio_descripcion_cotizada,"
                    "duracion_cotizada_minutos,modalidad_cotizada,zona_horaria_cotizada,"
                    "hold_expira_at,respuesta_expira_at,clave_idempotencia,hash_solicitud) "
                    "VALUES (:company_id,:professional_id,:service_id,:booking_date,:start_time,"
                    ":description,CASE WHEN CAST(:quote AS numeric)=0 "
                    "THEN 'ENVIADA' ELSE 'PENDIENTE_PAGO' END,"
                    ":slot_start,:slot_end,:quote,:service_name,:service_description,"
                    ":service_duration,CAST(:service_modality AS public.modalidad_atencion_enum),"
                    ":timezone_name,"
                    "CASE WHEN CAST(:quote AS numeric)=0 THEN NULL ELSE "
                    "clock_timestamp()+make_interval(mins => :hold_minutes) END,"
                    "CASE WHEN CAST(:quote AS numeric)=0 THEN "
                    "clock_timestamp()+interval '48 hours' ELSE NULL END,"
                    ":idempotency_key,:request_hash) "
                    "RETURNING solicitud_contacto_id,servicio_id,estado,fecha_preferida,"
                    "hora_preferida,descripcion,monto_cotizado,servicio_nombre_cotizado,"
                    "servicio_descripcion_cotizada,duracion_cotizada_minutos,"
                    "modalidad_cotizada::text AS modalidad_cotizada,zona_horaria_cotizada,"
                    "hold_expira_at,created_at"
                ),
                {
                    "company_id": company_id,
                    "professional_id": professional_id,
                    "service_id": request.servicio_id,
                    "booking_date": request.fecha_preferida,
                    "start_time": request.hora_preferida,
                    "description": request.descripcion,
                    "slot_start": slot_start,
                    "slot_end": slot_end,
                    "quote": service["tarifa_referencial"],
                    "service_name": service["nombre"],
                    "service_description": service["descripcion"],
                    "service_duration": service["duracion_estimada_minutos"],
                    "service_modality": service["modalidad"],
                    "timezone_name": timezone_name,
                    "hold_minutes": RESERVATION_HOLD_MINUTES,
                    "idempotency_key": idempotency_key,
                    "request_hash": request_hash,
                },
            )
        )
        .mappings()
        .one()
    )
    if service["tarifa_referencial"] == 0:
        await create_collaborator_notification(
            session,
            collaborator_id=professional_id,
            category=CollaboratorNotificationCategory.NEW_REQUEST,
            title="Nueva solicitud de servicio",
            message=(
                "Tienes una nueva solicitud de servicio. Revisa tu bandeja para ver los detalles."
            ),
            priority="ALTA",
            destination=f"/app/solicitudes/{row['solicitud_contacto_id']}",
        )
    return _reservation_response(row)
