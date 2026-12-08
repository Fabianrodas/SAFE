"""Recuperación y cambio de contraseña con tokens de un solo uso."""

import asyncio
import hashlib
import secrets
from typing import cast
from uuid import UUID

from argon2.exceptions import InvalidHashError, VerifyMismatchError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import BadRequestError, UnauthenticatedError
from app.modules.identity.registration import PASSWORD_HASHER
from app.modules.identity.schemas import PasswordChangeRequest, ResetPasswordRequest

_FIND_RECOVERABLE_USER = text(
    """
    SELECT usuario_id, correo FROM public.usuario
    WHERE lower(correo)=:email AND correo_verificado=true
      AND estado='ACTIVO' AND deleted_at IS NULL
    LIMIT 1
    FOR UPDATE
    """
)
_INVALIDATE_RESET_TOKENS = text(
    """
    UPDATE public.token_usuario SET used_at=now()
    WHERE usuario_id=:user_id AND tipo='RECUPERACION_PASSWORD'
      AND used_at IS NULL AND expires_at > now()
    """
)
_INSERT_RESET_TOKEN = text(
    """
    INSERT INTO public.token_usuario (usuario_id, tipo, token_hash, expires_at)
    VALUES (:user_id, 'RECUPERACION_PASSWORD', :token_hash,
            now() + make_interval(mins => :ttl_minutes))
    """
)
_CONSUME_RESET_TOKEN = text(
    """
    UPDATE public.token_usuario
    SET used_at=now()
    WHERE token_hash=:token_hash AND tipo='RECUPERACION_PASSWORD'
      AND used_at IS NULL AND expires_at > now()
    RETURNING usuario_id
    """
)
_UPDATE_PASSWORD = text(
    """
    UPDATE public.usuario SET password_hash=:password_hash, updated_at=now()
    WHERE usuario_id=:user_id AND estado='ACTIVO' AND deleted_at IS NULL
    RETURNING usuario_id
    """
)
_REVOKE_SESSIONS = text(
    """
    UPDATE public.sesion_usuario
    SET revocada=true, fecha_cierre=coalesce(fecha_cierre, now())
    WHERE usuario_id=:user_id AND revocada=false AND fecha_cierre IS NULL
    """
)
_FIND_PASSWORD = text(
    "SELECT password_hash FROM public.usuario WHERE usuario_id=:user_id "
    "AND estado='ACTIVO' AND deleted_at IS NULL FOR UPDATE"
)


async def issue_password_reset(
    session: AsyncSession,
    email: str,
    *,
    ttl_minutes: int,
) -> tuple[str, str] | None:
    normalized_email = email.strip().casefold()
    row = (
        (await session.execute(_FIND_RECOVERABLE_USER, {"email": normalized_email}))
        .mappings()
        .one_or_none()
    )
    if row is None:
        return None

    await session.execute(_INVALIDATE_RESET_TOKENS, {"user_id": row["usuario_id"]})
    token = secrets.token_urlsafe(32)
    await session.execute(
        _INSERT_RESET_TOKEN,
        {
            "user_id": row["usuario_id"],
            "token_hash": hashlib.sha256(token.encode()).hexdigest(),
            "ttl_minutes": ttl_minutes,
        },
    )
    return row["correo"], token


async def reset_password(session: AsyncSession, payload: ResetPasswordRequest) -> UUID:
    raw_token = payload.token.get_secret_value()
    result = await session.execute(
        _CONSUME_RESET_TOKEN,
        {"token_hash": hashlib.sha256(raw_token.encode()).hexdigest()},
    )
    user_id = result.scalar_one_or_none()
    if user_id is None:
        raise BadRequestError(
            "PASSWORD_RESET_TOKEN_INVALID",
            "El enlace es inv\u00e1lido, ya se us\u00f3 o venci\u00f3.",
        )

    password = payload.password.get_secret_value()
    if len(password) < 12 or len(password) > 128:
        raise BadRequestError(
            "PASSWORD_POLICY", "La contrase\u00f1a debe tener entre 12 y 128 caracteres."
        )
    password_hash = await asyncio.to_thread(PASSWORD_HASHER.hash, password)
    updated = await session.scalar(
        _UPDATE_PASSWORD, {"user_id": user_id, "password_hash": password_hash}
    )
    if updated is None:
        raise BadRequestError(
            "PASSWORD_RESET_TOKEN_INVALID",
            "El enlace es inv\u00e1lido, ya se us\u00f3 o venci\u00f3.",
        )
    await session.execute(_INVALIDATE_RESET_TOKENS, {"user_id": user_id})
    await session.execute(_REVOKE_SESSIONS, {"user_id": user_id})
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"password_changed": False},
        after={"password_changed": True, "sessions_revoked": True},
        actor_id=user_id,
    )
    return cast(UUID, user_id)


async def change_password(
    session: AsyncSession, user_id: UUID, payload: PasswordChangeRequest
) -> None:
    encoded = await session.scalar(_FIND_PASSWORD, {"user_id": user_id})
    if encoded is None or not await _verify_current_password(
        str(encoded), payload.current_password.get_secret_value()
    ):
        raise UnauthenticatedError(
            "CURRENT_PASSWORD_INVALID", "La contraseña actual no es correcta."
        )
    password = payload.new_password.get_secret_value()
    if len(password) < 12 or len(password) > 128:
        raise BadRequestError(
            "PASSWORD_POLICY", "La contraseña debe tener entre 12 y 128 caracteres."
        )
    password_hash = await asyncio.to_thread(PASSWORD_HASHER.hash, password)
    await session.execute(_UPDATE_PASSWORD, {"user_id": user_id, "password_hash": password_hash})
    await session.execute(_INVALIDATE_RESET_TOKENS, {"user_id": user_id})
    await session.execute(_REVOKE_SESSIONS, {"user_id": user_id})
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"password_changed": False},
        after={"password_changed": True, "sessions_revoked": True},
        actor_id=user_id,
    )


async def _verify_current_password(encoded: str, password: str) -> bool:
    try:
        return await asyncio.to_thread(PASSWORD_HASHER.verify, encoded, password)
    except (VerifyMismatchError, InvalidHashError):
        return False
