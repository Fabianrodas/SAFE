"""Use cases for the profile owned by the authenticated collaborator."""

from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import column, func, table, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ForbiddenError, UnauthenticatedError, UnprocessableError
from app.modules.collaborators.schemas import (
    CollaboratorProfilePatchRequest,
    CollaboratorProfileResponse,
)
from app.modules.collaborators.specialties import get_specialty_context, replace_specialty_set

_ACTOR_ROLE = text(
    "SELECT r.codigo AS role FROM public.usuario u "
    "JOIN public.rol r USING (rol_id) "
    "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL AND r.activo"
)

_OWN_PROFILE = text(
    """
    SELECT c.colaborador_id AS id, u.usuario_id AS user_id,
           u.nombres, u.apellidos, u.correo, u.telefono, u.pais, u.ciudad,
           c.area_especializacion, c.profesion, c.trabajo_actual,
           c.descripcion_profesional, c.modalidad_atencion::text AS modalidad_atencion,
           c.pais_atencion, c.ciudad_atencion, c.zona_horaria,
           c.tarifa_referencial, c.anios_experiencia, c.cv_url IS NOT NULL AS cv_presente,
           c.cv_visible,
           c.estado_disponibilidad,c.numero_licencia,c.entidad_emisora,
           c.archivo_credencial_url IS NOT NULL AS credencial_presente
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.codigo='COLABORADOR' AND r.activo
    JOIN public.colaborador c ON c.usuario_id=u.usuario_id AND c.estado='ACTIVO'
    JOIN public.postulacion_profesional p
      ON p.postulacion_id=c.postulacion_id AND p.estado='APROBADA'
    WHERE u.usuario_id=:user_id AND u.estado='ACTIVO'
      AND u.deleted_at IS NULL AND u.correo_verificado=true
    """
)

_UPDATE_USER_COLUMNS = {
    "nombres": "nombres",
    "apellidos": "apellidos",
    "telefono": "telefono",
    "pais": "pais",
    "ciudad": "ciudad",
}
_UPDATE_COLLABORATOR_COLUMNS = {
    "area_especializacion": "area_especializacion",
    "profesion": "profesion",
    "trabajo_actual": "trabajo_actual",
    "descripcion_profesional": "descripcion_profesional",
    "modalidad_atencion": "modalidad_atencion",
    "pais_atencion": "pais_atencion",
    "ciudad_atencion": "ciudad_atencion",
    "zona_horaria": "zona_horaria",
    "tarifa_referencial": "tarifa_referencial",
    "anios_experiencia": "anios_experiencia",
    "numero_licencia": "numero_licencia",
    "entidad_emisora": "entidad_emisora",
}
_USER_TABLE = table(
    "usuario",
    column("usuario_id"),
    column("nombres"),
    column("apellidos"),
    column("telefono"),
    column("pais"),
    column("ciudad"),
    column("updated_at"),
    schema="public",
)
_COLLABORATOR_TABLE = table(
    "colaborador",
    column("usuario_id"),
    column("estado"),
    column("area_especializacion"),
    column("profesion"),
    column("trabajo_actual"),
    column("descripcion_profesional"),
    column("modalidad_atencion"),
    column("pais_atencion"),
    column("ciudad_atencion"),
    column("zona_horaria"),
    column("tarifa_referencial"),
    column("anios_experiencia"),
    column("numero_licencia"),
    column("entidad_emisora"),
    column("updated_at"),
    schema="public",
)


def _audit_value(value: object) -> object:
    return format(value, "f") if isinstance(value, Decimal) else value


async def _require_own_profile(
    session: AsyncSession, user_id: UUID, *, lock: bool = False
) -> dict[str, Any]:
    role = await session.scalar(_ACTOR_ROLE, {"user_id": user_id})
    if role is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    if role != "COLABORADOR":
        raise ForbiddenError(
            "COLLABORATOR_REQUIRED", "Solo una cuenta Colaborador puede administrar su perfil."
        )

    statement = _OWN_PROFILE
    if lock:
        statement = text(f"{_OWN_PROFILE.text.rstrip()} FOR UPDATE OF u,c")
    row = (await session.execute(statement, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise ForbiddenError(
            "COLLABORATOR_PROFILE_UNAVAILABLE",
            "El perfil de colaborador no está disponible para esta cuenta.",
        )
    return dict(row)


async def get_own_collaborator_profile(
    session: AsyncSession, user_id: UUID
) -> CollaboratorProfileResponse:
    row = await _require_own_profile(session, user_id)
    row.update(await get_specialty_context(session, row["id"]))
    return CollaboratorProfileResponse.model_validate(row)


async def update_own_collaborator_profile(
    session: AsyncSession, user_id: UUID, payload: CollaboratorProfilePatchRequest
) -> CollaboratorProfileResponse:
    current = await _require_own_profile(session, user_id, lock=True)
    updates = payload.model_dump(exclude_unset=True)
    updates.pop("especialidades", None)
    if {"numero_licencia", "entidad_emisora"}.intersection(updates):
        number = updates.get("numero_licencia", current["numero_licencia"])
        issuer = updates.get("entidad_emisora", current["entidad_emisora"])
        if bool(number) != bool(issuer):
            raise UnprocessableError(
                "CREDENTIAL_INCOMPLETE", "Indica el número de licencia y su entidad emisora juntos."
            )
    user_updates = {
        key: updates[key]
        for key in _UPDATE_USER_COLUMNS
        if key in updates and updates[key] != current[key]
    }
    collaborator_updates = {
        key: updates[key]
        for key in _UPDATE_COLLABORATOR_COLUMNS
        if key in updates and updates[key] != current[key]
    }

    if user_updates:
        await session.execute(
            update(_USER_TABLE)
            .where(_USER_TABLE.c.usuario_id == user_id)
            .values(**user_updates, updated_at=func.now())
        )
        await record_change(
            session,
            table="usuario",
            record_id=user_id,
            action="UPDATE",
            actor_id=user_id,
            before={key: _audit_value(current[key]) for key in user_updates},
            after={key: _audit_value(value) for key, value in user_updates.items()},
        )

    if collaborator_updates:
        await session.execute(
            update(_COLLABORATOR_TABLE)
            .where(
                _COLLABORATOR_TABLE.c.usuario_id == user_id,
                _COLLABORATOR_TABLE.c.estado == "ACTIVO",
            )
            .values(**collaborator_updates, updated_at=func.now())
        )
        await record_change(
            session,
            table="colaborador",
            record_id=current["id"],
            action="UPDATE",
            actor_id=user_id,
            before={key: _audit_value(current[key]) for key in collaborator_updates},
            after={key: _audit_value(value) for key, value in collaborator_updates.items()},
        )

    if payload.especialidades is not None:
        await replace_specialty_set(session, current["id"], user_id, payload.especialidades)

    return await get_own_collaborator_profile(session, user_id)
