"""One-time activation for a collaborator approved by SAFE administrators."""

import asyncio
import hashlib
from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import BadRequestError
from app.modules.identity.registration import PASSWORD_HASHER

_CONSUME_ACTIVATION = text(
    "UPDATE public.token_usuario t SET used_at=now() "
    "FROM public.usuario u JOIN public.rol r USING(rol_id) "
    "JOIN public.colaborador c USING(usuario_id) "
    "JOIN public.postulacion_profesional p USING(postulacion_id) "
    "WHERE t.usuario_id=u.usuario_id AND t.token_hash=:token_hash "
    "AND t.tipo='ACTIVACION_COLABORADOR' AND t.used_at IS NULL AND t.expires_at>now() "
    "AND u.estado='INACTIVO' AND u.correo_verificado=false AND u.deleted_at IS NULL "
    "AND r.codigo='COLABORADOR' AND r.activo AND c.estado='INACTIVO' AND p.estado='APROBADA' "
    "RETURNING u.usuario_id,c.colaborador_id"
)
_ENABLE_USER = text(
    "UPDATE public.usuario SET password_hash=:password_hash,correo_verificado=true,"
    "estado='ACTIVO',updated_at=now() WHERE usuario_id=:user_id AND estado='INACTIVO' "
    "AND correo_verificado=false RETURNING usuario_id"
)
_ENABLE_COLLABORATOR = text(
    "UPDATE public.colaborador SET estado='ACTIVO',updated_at=now() "
    "WHERE colaborador_id=:collaborator_id AND estado='INACTIVO' "
    "RETURNING colaborador_id"
)


async def activate_collaborator_account(
    session: AsyncSession, *, token: str, password: str
) -> UUID:
    """Consume an approved collaborator's activation link and set their password."""
    if len(password) < 12 or len(password) > 128:
        raise BadRequestError(
            "PASSWORD_POLICY", "La contraseña debe tener entre 12 y 128 caracteres."
        )

    password_hash = await asyncio.to_thread(PASSWORD_HASHER.hash, password)
    consumed = await session.execute(
        _CONSUME_ACTIVATION,
        {"token_hash": hashlib.sha256(token.encode()).hexdigest()},
    )
    account = consumed.one_or_none()
    if account is None:
        raise BadRequestError(
            "COLLABORATOR_ACTIVATION_TOKEN_INVALID",
            "El enlace de activación es inválido, ya se usó o venció.",
        )
    user_id, collaborator_id = cast(tuple[UUID, UUID], account)

    enabled_user = await session.scalar(
        _ENABLE_USER, {"user_id": user_id, "password_hash": password_hash}
    )
    enabled_collaborator = await session.scalar(
        _ENABLE_COLLABORATOR, {"collaborator_id": collaborator_id}
    )
    if enabled_user is None or enabled_collaborator is None:
        raise BadRequestError(
            "COLLABORATOR_ACTIVATION_TOKEN_INVALID",
            "El enlace de activación es inválido, ya se usó o venció.",
        )

    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"estado": "INACTIVO", "correo_verificado": False},
        after={"estado": "ACTIVO", "correo_verificado": True, "password_changed": True},
        actor_id=user_id,
    )
    await record_change(
        session,
        table="colaborador",
        record_id=collaborator_id,
        action="UPDATE",
        before={"estado": "INACTIVO"},
        after={"estado": "ACTIVO", "visible_marketplace": False},
        actor_id=user_id,
    )
    return user_id
