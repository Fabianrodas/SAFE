"""Owned service mutations preserve quote and appointment history."""

import hashlib
import json
from decimal import Decimal
from uuid import UUID

from sqlalchemy import column, func, table, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError
from app.modules.collaborators.profile import _require_own_profile
from app.modules.collaborators.service_schemas import (
    ServiceCreateRequest,
    ServicePatchRequest,
    ServiceResponse,
    ServicesPageResponse,
)

_SELECT = (
    "SELECT servicio_id AS id,colaborador_id,nombre,descripcion,duracion_estimada_minutos,"
    "tarifa_referencial,moneda,modalidad::text AS modalidad,icon_key,activo "
    "FROM public.servicio_profesional "
)
_SERVICE_TABLE = table(
    "servicio_profesional",
    *(
        column(name)
        for name in (
            "servicio_id",
            "colaborador_id",
            "nombre",
            "descripcion",
            "duracion_estimada_minutos",
            "tarifa_referencial",
            "modalidad",
            "icon_key",
            "activo",
            "updated_at",
        )
    ),
    schema="public",
)


async def list_own_services(
    session: AsyncSession, user_id: UUID, *, page: int, page_size: int, active_only: bool
) -> ServicesPageResponse:
    profile = await _require_own_profile(session, user_id)
    parameters = {"id": profile["id"], "active": active_only}
    condition = "WHERE colaborador_id=:id AND (NOT :active OR activo) "
    total = await session.scalar(
        text(
            "SELECT count(*) FROM public.servicio_profesional "
            "WHERE colaborador_id=:id AND (NOT :active OR activo)"
        ),
        parameters,
    )
    rows = (
        (
            await session.execute(
                text(
                    _SELECT
                    + condition
                    + "ORDER BY created_at,servicio_id LIMIT :limit OFFSET :offset"
                ),
                {**parameters, "limit": page_size, "offset": (page - 1) * page_size},
            )
        )
        .mappings()
        .all()
    )
    return ServicesPageResponse(
        items=[ServiceResponse.model_validate(row) for row in rows],
        total=total or 0,
        page=page,
        page_size=page_size,
    )


async def create_own_service(
    session: AsyncSession, user_id: UUID, request_id: UUID, payload: ServiceCreateRequest
) -> ServiceResponse:
    profile = await _require_own_profile(session, user_id, lock=True)
    canonical = payload.model_dump(mode="json")
    canonical["tarifa_referencial"] = str(payload.tarifa_referencial.quantize(Decimal("0.01")))
    digest = hashlib.sha256(json.dumps(canonical, sort_keys=True).encode()).hexdigest()
    existing = (
        (
            await session.execute(
                text(
                    _SELECT.replace("FROM public", ",create_payload_hash FROM public")
                    + "WHERE colaborador_id=:id AND create_request_id=:request"
                ),
                {"id": profile["id"], "request": request_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if existing is not None:
        if existing["create_payload_hash"] != digest:
            raise ConflictError(
                "SERVICE_IDEMPOTENCY_CONFLICT", "La clave de creación ya corresponde a otros datos."
            )
        return ServiceResponse.model_validate(existing)
    count = await session.scalar(
        text("SELECT count(*) FROM public.servicio_profesional WHERE colaborador_id=:id"),
        {"id": profile["id"]},
    )
    if count is not None and count >= 100:
        raise ConflictError(
            "SERVICE_LIMIT_REACHED", "Puedes administrar hasta 100 servicios; edita o reactiva uno."
        )
    service_id = await session.scalar(
        text(
            "INSERT INTO public.servicio_profesional "
            "(colaborador_id,nombre,descripcion,duracion_estimada_minutos,tarifa_referencial,"
            "modalidad,icon_key,create_request_id,create_payload_hash) "
            "VALUES (:owner,:nombre,:descripcion,:duracion_estimada_minutos,:tarifa_referencial,"
            "CAST(:modalidad AS public.modalidad_atencion_enum),:icon_key,:request,:hash) "
            "RETURNING servicio_id"
        ),
        {**payload.model_dump(), "owner": profile["id"], "request": request_id, "hash": digest},
    )
    response = await _get_service(session, profile["id"], service_id)
    await record_change(
        session,
        table="servicio_profesional",
        record_id=response.id,
        actor_id=user_id,
        action="INSERT",
        after=response.model_dump(mode="json"),
    )
    return response


async def _get_service(session: AsyncSession, owner_id: UUID, service_id: UUID) -> ServiceResponse:
    row = (
        (
            await session.execute(
                text(_SELECT + "WHERE colaborador_id=:owner AND servicio_id=:id FOR UPDATE"),
                {"owner": owner_id, "id": service_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("SERVICE_NOT_FOUND", "No encontramos este servicio en tu perfil.")
    return ServiceResponse.model_validate(row)


async def update_own_service(
    session: AsyncSession, user_id: UUID, service_id: UUID, payload: ServicePatchRequest
) -> ServiceResponse:
    profile = await _require_own_profile(session, user_id, lock=True)
    current = await _get_service(session, profile["id"], service_id)
    values = {
        key: value
        for key, value in payload.model_dump(exclude_unset=True).items()
        if value != getattr(current, key)
    }
    if not values:
        return current
    await session.execute(
        update(_SERVICE_TABLE)
        .where(
            _SERVICE_TABLE.c.servicio_id == service_id,
            _SERVICE_TABLE.c.colaborador_id == profile["id"],
        )
        .values(**values, updated_at=func.now())
    )
    response = await _get_service(session, profile["id"], service_id)
    before = current.model_dump(mode="json")
    after = response.model_dump(mode="json")
    await record_change(
        session,
        table="servicio_profesional",
        record_id=service_id,
        actor_id=user_id,
        action="UPDATE",
        before={key: before[key] for key in values},
        after={key: after[key] for key in values},
    )
    if values.get("activo") is False:
        has_active_service = await session.scalar(
            text(
                "SELECT EXISTS(SELECT 1 FROM public.servicio_profesional "
                "WHERE colaborador_id=:collaborator_id AND activo)"
            ),
            {"collaborator_id": profile["id"]},
        )
        if not has_active_service and (
            profile["estado_disponibilidad"] != "NO_DISPONIBLE"
            or profile["visible_marketplace"]
        ):
            await session.execute(
                text(
                    "UPDATE public.colaborador SET estado_disponibilidad='NO_DISPONIBLE',"
                    "visible_marketplace=false,updated_at=now() "
                    "WHERE colaborador_id=:collaborator_id"
                ),
                {"collaborator_id": profile["id"]},
            )
            await record_change(
                session,
                table="colaborador",
                record_id=profile["id"],
                actor_id=user_id,
                action="UPDATE",
                before={
                    "estado_disponibilidad": profile["estado_disponibilidad"],
                    "visible_marketplace": profile["visible_marketplace"],
                },
                after={
                    "estado_disponibilidad": "NO_DISPONIBLE",
                    "visible_marketplace": False,
                },
            )
    return response
