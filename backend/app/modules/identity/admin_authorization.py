"""Autorización ADMIN consultada por sesión y verificación TOTP de refuerzo."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.authorization import AdminAccess, require_admin_permissions
from app.core.config import Settings
from app.core.errors import (
    ForbiddenError,
    RateLimitedError,
    ServiceUnavailableError,
    UnauthenticatedError,
)
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.identity.totp import valid_totp_step

ADMIN_STEP_UP_LOCK_ATTEMPTS = 5
ADMIN_STEP_UP_LOCK_DURATION = timedelta(minutes=15)

_LOAD_ACCESS = text(
    """
    SELECT r.codigo AS role,u.mfa_habilitado,s.admin_step_up_at,
           ARRAY(
               SELECT DISTINCT p.codigo FROM public.rol_permiso rp
               JOIN public.permiso p ON p.permiso_id=rp.permiso_id AND p.activo
               WHERE rp.rol_id=u.rol_id ORDER BY p.codigo
           ) AS permissions
    FROM public.sesion_usuario s
    JOIN public.usuario u ON u.usuario_id=s.usuario_id
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo
    WHERE s.sesion_id=:session_id AND s.usuario_id=:user_id
      AND s.revocada=false AND s.fecha_cierre IS NULL AND s.fecha_expiracion>now()
      AND u.estado='ACTIVO' AND u.deleted_at IS NULL AND u.correo_verificado=true
    """
)
# Mismo orden de bloqueo que el cambio de contraseña (usuario y luego sesiones):
# con el orden inverso, un step-up y un cambio simultáneos podían interbloquearse.
_LOCK_USER = text("SELECT 1 FROM public.usuario WHERE usuario_id=:user_id FOR UPDATE")
_LOCK_STEP_UP_SESSION = text(
    """
    SELECT s.admin_step_up_attempts,s.admin_step_up_locked_until,
           u.mfa_habilitado,u.mfa_last_used_step,
           pgp_sym_decrypt(u.mfa_secret_enc,:key) AS mfa_secret,
           r.codigo AS role,
           EXISTS (
               SELECT 1 FROM public.rol_permiso rp
               JOIN public.permiso p ON p.permiso_id=rp.permiso_id AND p.activo
               WHERE rp.rol_id=u.rol_id AND p.codigo='ADMIN_ACCESS'
           ) AS has_admin_access,
           clock_timestamp() AS db_now
    FROM public.sesion_usuario s
    JOIN public.usuario u ON u.usuario_id=s.usuario_id
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo
    WHERE s.sesion_id=:session_id AND s.usuario_id=:user_id
      AND s.revocada=false AND s.fecha_cierre IS NULL AND s.fecha_expiracion>now()
      AND u.estado='ACTIVO' AND u.deleted_at IS NULL AND u.correo_verificado=true
    FOR UPDATE OF s
    """
)
_RECORD_FAILED_STEP_UP = text(
    """
    UPDATE public.sesion_usuario
    SET admin_step_up_attempts=:attempts,admin_step_up_locked_until=:locked_until
    WHERE sesion_id=:session_id AND usuario_id=:user_id
    """
)
_CONSUME_TOTP = text(
    """
    UPDATE public.usuario SET mfa_last_used_step=:step
    WHERE usuario_id=:user_id AND mfa_habilitado=true
      AND (mfa_last_used_step IS NULL OR mfa_last_used_step<:step)
    RETURNING usuario_id
    """
)
_RECORD_STEP_UP = text(
    """
    UPDATE public.sesion_usuario
    SET admin_step_up_at=:step_up_at,admin_step_up_attempts=0,
        admin_step_up_locked_until=NULL
    WHERE sesion_id=:session_id AND usuario_id=:user_id
    RETURNING admin_step_up_at
    """
)


@dataclass(frozen=True)
class AdminAuthorization:
    permissions: tuple[str, ...]
    step_up_valid_until: datetime | None


def _mfa_encryption_key(settings: Settings) -> str:
    if settings.mfa_encryption_key is None:
        raise ServiceUnavailableError(
            "MFA_ENCRYPTION_NOT_CONFIGURED", "La autenticación en dos pasos no está disponible."
        )
    key = settings.mfa_encryption_key.get_secret_value()
    if len(key) < 32:
        raise ServiceUnavailableError(
            "MFA_ENCRYPTION_NOT_CONFIGURED", "La clave de cifrado MFA debe tener 32 caracteres."
        )
    return key


async def load_admin_access(
    session: AsyncSession, authenticated: AuthenticatedSession
) -> AdminAccess:
    row = (
        (
            await session.execute(
                _LOAD_ACCESS,
                {"session_id": authenticated.session_id, "user_id": authenticated.user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    permissions = frozenset(row["permissions"] or ())
    return AdminAccess(
        role=row["role"],
        mfa_enabled=bool(row["mfa_habilitado"]),
        permissions=permissions,
        step_up_at=row["admin_step_up_at"],
    )


async def read_admin_authorization(
    session: AsyncSession,
    authenticated: AuthenticatedSession,
    *,
    now: datetime | None = None,
) -> AdminAuthorization:
    access = await load_admin_access(session, authenticated)
    require_admin_permissions(access, {"ADMIN_ACCESS"}, now=now)
    expires_at = None
    if access.step_up_at is not None:
        instant = now or datetime.now(UTC)
        valid_until = access.step_up_at + timedelta(minutes=5)
        if access.step_up_at <= instant <= valid_until:
            expires_at = valid_until
    return AdminAuthorization(
        permissions=tuple(sorted(access.permissions)),
        step_up_valid_until=expires_at,
    )


def _invalid_step_up(
    attempts: int, session_id: UUID, user_id: UUID, now: datetime
) -> dict[str, object]:
    next_attempt = attempts + 1
    lock_until = None
    if next_attempt >= ADMIN_STEP_UP_LOCK_ATTEMPTS:
        next_attempt = ADMIN_STEP_UP_LOCK_ATTEMPTS
        lock_until = now + ADMIN_STEP_UP_LOCK_DURATION
    return {
        "attempts": next_attempt,
        "locked_until": lock_until,
        "session_id": session_id,
        "user_id": user_id,
    }


async def _record_invalid_code(
    session: AsyncSession,
    *,
    attempts: int,
    session_id: UUID,
    user_id: UUID,
    now: datetime,
) -> None:
    values = _invalid_step_up(attempts, session_id, user_id, now)
    await session.execute(_RECORD_FAILED_STEP_UP, values)
    if values["locked_until"] is not None:
        raise RateLimitedError(
            "ADMIN_STEP_UP_LOCKED", "La verificación quedó bloqueada durante 15 minutos."
        )
    raise ForbiddenError("ADMIN_STEP_UP_INVALID", "El código de autenticación no es válido.")


async def perform_admin_step_up(
    session: AsyncSession,
    authenticated: AuthenticatedSession,
    code: str,
    settings: Settings,
) -> datetime:
    key = _mfa_encryption_key(settings)
    await session.execute(_LOCK_USER, {"user_id": authenticated.user_id})
    row = (
        (
            await session.execute(
                _LOCK_STEP_UP_SESSION,
                {
                    "session_id": authenticated.session_id,
                    "user_id": authenticated.user_id,
                    "key": key,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    access = AdminAccess(
        role=row["role"],
        mfa_enabled=bool(row["mfa_habilitado"]),
        permissions=frozenset({"ADMIN_ACCESS"}) if row["has_admin_access"] else frozenset(),
    )
    require_admin_permissions(access, {"ADMIN_ACCESS"})

    now = row["db_now"]
    locked_until = row["admin_step_up_locked_until"]
    attempts = int(row["admin_step_up_attempts"])
    if locked_until is not None:
        if locked_until > now:
            raise RateLimitedError(
                "ADMIN_STEP_UP_LOCKED", "La verificación quedó bloqueada durante 15 minutos."
            )
        attempts = 0

    secret = row["mfa_secret"]
    step = valid_totp_step(secret, code) if secret else None
    if step is None:
        await _record_invalid_code(
            session,
            attempts=attempts,
            session_id=authenticated.session_id,
            user_id=authenticated.user_id,
            now=now,
        )
    consumed = await session.scalar(_CONSUME_TOTP, {"step": step, "user_id": authenticated.user_id})
    if consumed is None:
        await _record_invalid_code(
            session,
            attempts=attempts,
            session_id=authenticated.session_id,
            user_id=authenticated.user_id,
            now=now,
        )
    step_up_at = await session.scalar(
        _RECORD_STEP_UP,
        {
            "step_up_at": now,
            "session_id": authenticated.session_id,
            "user_id": authenticated.user_id,
        },
    )
    if step_up_at is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    return cast(datetime, step_up_at)
