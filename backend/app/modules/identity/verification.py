"""Lifecycle de tokens para verificación de correo."""

import hashlib

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import BadRequestError

_CONSUME_TOKEN = text(
    """
    UPDATE public.token_usuario
    SET used_at = now()
    WHERE token_hash = :token_hash
      AND tipo = 'VERIFICACION_CORREO'
      AND used_at IS NULL
      AND expires_at > now()
    RETURNING usuario_id
    """
)
_VERIFY_USER = text(
    """
    UPDATE public.usuario
    SET correo_verificado = true, updated_at = now()
    WHERE usuario_id = :user_id AND correo_verificado = false
    RETURNING usuario_id
    """
)


async def verify_email(session: AsyncSession, token: str) -> None:
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    result = await session.execute(_CONSUME_TOKEN, {"token_hash": token_hash})
    user_id = result.scalar_one_or_none()
    if user_id is None:
        raise BadRequestError(
            "EMAIL_TOKEN_INVALID", "El enlace de verificación es inválido o venció."
        )

    verified = await session.scalar(_VERIFY_USER, {"user_id": user_id})
    if verified is None:
        raise BadRequestError(
            "EMAIL_TOKEN_INVALID", "El enlace de verificación es inválido o venció."
        )
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"correo_verificado": False},
        after={"correo_verificado": True},
        actor_id=user_id,
    )
