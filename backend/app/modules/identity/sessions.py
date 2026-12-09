"""Casos de uso de autenticación y lifecycle de sesiones opacas."""

import asyncio
import hashlib
import ipaddress
import secrets
from dataclasses import dataclass
from uuid import UUID

from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_system_log
from app.core.config import Settings
from app.core.errors import (
    ForbiddenError,
    ServiceUnavailableError,
    UnauthenticatedError,
)
from app.modules.billing.subscriptions import ensure_initial_trial
from app.modules.identity.registration import PASSWORD_HASHER
from app.modules.identity.schemas import LoginRequest, SessionUserResponse
from app.modules.identity.totp import valid_totp_step

_DUMMY_ARGON2_DIGEST = (
    "$argon2id$v=19$m=65536,t=3,p=4$1Yk+ZUrrMQp8psoZ5W9/xg$"
    "zFSLfZO764TFVtXnkqmO5Dsdw9P9dJtGkDXpBBU8WgY"
)

_FIND_LOGIN_USER = text(
    """
    SELECT u.usuario_id, u.rol_id, u.nombres, u.apellidos, u.correo,
           u.telefono, u.pais, u.ciudad, u.password_hash,
           u.correo_verificado, u.mfa_habilitado, u.estado, r.codigo AS role
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id = u.rol_id
    WHERE lower(u.correo) = :email AND u.deleted_at IS NULL
    LIMIT 1
    """
)
_INSERT_SESSION = text(
    """
    INSERT INTO public.sesion_usuario (
        usuario_id, token_hash, direccion_ip, user_agent, recordarme,
        fecha_inicio, fecha_expiracion, empresa_activa_id, admin_step_up_at
    )
    VALUES (
        :user_id, :token_hash, CAST(:ip AS inet), :user_agent, :remember,
        now(), now() + CASE WHEN :remember
            THEN make_interval(days => :duration)
            ELSE make_interval(hours => :duration)
        END,
        (SELECT empresa_id FROM public.empresa WHERE usuario_id=:user_id AND estado='ACTIVA'
         ORDER BY created_at, empresa_id LIMIT 1)
        ,CASE WHEN :admin_step_up THEN clock_timestamp() ELSE NULL END
    )
    RETURNING sesion_id
    """
)
# El login verifica Argon2 antes del bloqueo. Bajo el bloqueo vuelve a leer
# el estado de autenticación y usa la configuración de MFA que está vigente.
_LOCK_LOGIN_USER = text(
    "SELECT u.usuario_id,u.password_hash,u.estado,u.correo_verificado,u.mfa_habilitado,"
    "r.codigo AS role FROM public.usuario u "
    "JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo "
    "WHERE u.usuario_id=:id AND lower(u.correo)=:email AND u.deleted_at IS NULL "
    "FOR NO KEY UPDATE OF u"
)
_TOUCH_USER = text("UPDATE public.usuario SET ultimo_acceso=now() WHERE usuario_id=:id")
_FIND_SESSION = text(
    """
    SELECT s.sesion_id, u.usuario_id, r.codigo AS role, u.mfa_habilitado, s.empresa_activa_id
    FROM public.sesion_usuario s
    JOIN public.usuario u ON u.usuario_id=s.usuario_id
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo
    WHERE s.token_hash=:token_hash AND s.revocada=false
      AND s.fecha_cierre IS NULL AND s.fecha_expiracion > now()
      AND u.estado='ACTIVO' AND u.deleted_at IS NULL AND u.correo_verificado=true
    """
)
_CLOSE_SESSION = text(
    """
    UPDATE public.sesion_usuario
    SET fecha_cierre=now(), revocada=true
    WHERE sesion_id=:session_id AND revocada=false AND fecha_cierre IS NULL
    """
)
_USER_VIEW = text(
    """
    SELECT u.usuario_id, u.rol_id, u.nombres, u.apellidos, u.correo,
           u.telefono, u.pais, u.ciudad, u.mfa_habilitado, r.codigo AS role,
           coalesce(c.colaborador_id, NULL) AS collaborator_id,
           coalesce(c.estado, 'PERFIL_PENDIENTE') AS collaborator_state,
           onboarding.estado AS onboarding_state,
           onboarding.plan_codigo AS onboarding_plan_code,
           e.empresa_id, e.estado AS company_state,
           CASE WHEN active_company.empresa_id IS NULL THEN NULL
                ELSE active.empresa_activa_id END AS active_company_id
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id=u.rol_id
    LEFT JOIN public.colaborador c ON c.usuario_id=u.usuario_id
    LEFT JOIN LATERAL (
        SELECT empresa_id, estado FROM public.empresa
        WHERE usuario_id=u.usuario_id
        ORDER BY created_at LIMIT 1
    ) e ON true
    LEFT JOIN public.sesion_usuario AS active
      ON active.sesion_id=:session_id AND active.usuario_id=u.usuario_id
     AND active.revocada=false AND active.fecha_cierre IS NULL AND active.fecha_expiracion>now()
    LEFT JOIN public.empresa AS active_company
      ON active_company.empresa_id=active.empresa_activa_id
     AND active_company.usuario_id=u.usuario_id AND active_company.estado='ACTIVA'
    LEFT JOIN public.onboarding_empresa AS onboarding ON onboarding.usuario_id=u.usuario_id
    WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL
    """
)
_PERMISSIONS = text(
    """
    SELECT p.codigo FROM public.rol_permiso rp
    JOIN public.permiso p ON p.permiso_id=rp.permiso_id AND p.activo
    WHERE rp.rol_id=:role_id ORDER BY p.codigo
    """
)


@dataclass(frozen=True)
class AuthenticatedSession:
    session_id: UUID
    user_id: UUID
    role: str | None = None
    mfa_enabled: bool = False
    active_company_id: UUID | None = None


def _client_ip(request: Request) -> str | None:
    host = request.client.host if request.client else None
    if not host:
        return None
    try:
        return str(ipaddress.ip_address(host))
    except ValueError:
        return None


async def record_failed_login(session: AsyncSession, request: Request) -> None:
    """Persist a generic failed-login signal without account or credential data."""
    await record_system_log(
        session,
        action="AUTH_LOGIN_FAILURE",
        module="identity",
        ip=_client_ip(request),
    )


async def _verify_password(encoded: str, password: str) -> bool:
    try:
        return await asyncio.to_thread(PASSWORD_HASHER.verify, encoded, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


async def _load_user(
    session: AsyncSession, user_id: UUID, session_id: UUID | None = None
) -> SessionUserResponse:
    result = await session.execute(_USER_VIEW, {"user_id": user_id, "session_id": session_id})
    row = result.mappings().one_or_none()
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")

    role = row["role"]
    if role not in ("EMPRESA", "COLABORADOR", "ADMIN"):
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    permissions = await session.execute(_PERMISSIONS, {"role_id": row["rol_id"]})

    if role == "EMPRESA":
        profile_state = (
            "SIN_EMPRESA" if row["empresa_id"] is None else f"EMPRESA_{row['company_state']}"
        )
    elif role == "COLABORADOR":
        profile_state = str(row["collaborator_state"])
    else:
        profile_state = "ACTIVO"

    return SessionUserResponse(
        user_id=row["usuario_id"],
        email=row["correo"],
        nombres=row["nombres"],
        apellidos=row["apellidos"],
        telefono=row["telefono"] or "",
        pais=row["pais"] or "",
        ciudad=row["ciudad"] or "",
        role=role,
        mfa_enabled=row["mfa_habilitado"],
        permissions=(
            list(permissions.scalars()) if role != "ADMIN" or row["mfa_habilitado"] else []
        ),
        profile_state=profile_state,
        active_company_id=row["active_company_id"],
        collaborator_id=row["collaborator_id"],
        onboarding_state=(
            (row["onboarding_state"] or "COMPLETADO") if role == "EMPRESA" else "COMPLETADO"
        ),
        onboarding_plan_code=row["onboarding_plan_code"] if role == "EMPRESA" else None,
    )


async def login(
    session: AsyncSession,
    payload: LoginRequest,
    request: Request,
    settings: Settings,
) -> tuple[str, SessionUserResponse]:
    email = str(payload.correo).strip().casefold()
    result = await session.execute(_FIND_LOGIN_USER, {"email": email})
    row = result.mappings().one_or_none()
    encoded = row["password_hash"] if row is not None else _DUMMY_ARGON2_DIGEST
    valid_password = await _verify_password(encoded, payload.password.get_secret_value())
    if row is None or not valid_password or row["estado"] != "ACTIVO":
        raise UnauthenticatedError("INVALID_CREDENTIALS", "Correo o contraseña incorrectos.")
    locked = await session.execute(_LOCK_LOGIN_USER, {"id": row["usuario_id"], "email": email})
    row = locked.mappings().one_or_none()
    if row is None or row["password_hash"] != encoded or row["estado"] != "ACTIVO":
        raise UnauthenticatedError("INVALID_CREDENTIALS", "Correo o contraseña incorrectos.")
    if not row["correo_verificado"]:
        raise ForbiddenError("EMAIL_NOT_VERIFIED", "Verifica tu correo antes de iniciar sesión.")
    if row["role"] == "EMPRESA":
        onboarding_state = await session.scalar(
            text("SELECT estado FROM public.onboarding_empresa WHERE usuario_id=:user_id"),
            {"user_id": row["usuario_id"]},
        )
        if onboarding_state in (None, "COMPLETADO"):
            await ensure_initial_trial(session, row["usuario_id"])
    if row["mfa_habilitado"]:
        if payload.mfa_code is None:
            raise ForbiddenError("MFA_CODE_REQUIRED", "Ingresa el código de autenticación.")
        if settings.mfa_encryption_key is None:
            raise ServiceUnavailableError(
                "MFA_ENCRYPTION_NOT_CONFIGURED", "La autenticación en dos pasos no está disponible."
            )
        secret = await session.scalar(
            text(
                "SELECT pgp_sym_decrypt(mfa_secret_enc, :key) "
                "FROM public.usuario WHERE usuario_id=:id AND mfa_habilitado=true"
            ),
            {"key": settings.mfa_encryption_key.get_secret_value(), "id": row["usuario_id"]},
        )
        step = valid_totp_step(secret, payload.mfa_code) if secret else None
        if step is None:
            raise UnauthenticatedError(
                "MFA_INVALID_CODE", "El código de autenticación no es válido."
            )
        consumed_step = await session.scalar(
            text(
                "UPDATE public.usuario SET mfa_last_used_step=:step "
                "WHERE usuario_id=:id AND mfa_habilitado=true "
                "AND (mfa_last_used_step IS NULL OR mfa_last_used_step < :step) "
                "RETURNING usuario_id"
            ),
            {"id": row["usuario_id"], "step": step},
        )
        if consumed_step is None:
            raise UnauthenticatedError(
                "MFA_INVALID_CODE", "El código de autenticación no es válido."
            )

    raw_session = secrets.token_urlsafe(32)
    duration = (
        settings.remember_session_days if payload.recordarme else settings.session_max_age_hours
    )
    new_session = await session.execute(
        _INSERT_SESSION,
        {
            "user_id": row["usuario_id"],
            "token_hash": hashlib.sha256(raw_session.encode()).hexdigest(),
            "ip": _client_ip(request),
            "user_agent": request.headers.get("user-agent", "")[:1000],
            "remember": payload.recordarme,
            "duration": duration,
            "admin_step_up": row["role"] == "ADMIN" and bool(row["mfa_habilitado"]),
        },
    )
    await session.execute(_TOUCH_USER, {"id": row["usuario_id"]})
    await record_system_log(
        session,
        action="AUTH_LOGIN_SUCCESS",
        module="identity",
        actor_id=row["usuario_id"],
        actor_email=email,
        ip=_client_ip(request),
    )
    session_id = new_session.scalar_one()
    return raw_session, await _load_user(session, row["usuario_id"], session_id)


async def get_authenticated_session(
    session: AsyncSession, request: Request, settings: Settings
) -> AuthenticatedSession:
    raw_session = request.cookies.get(settings.session_cookie_name)
    if not raw_session:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    result = await session.execute(
        _FIND_SESSION,
        {"token_hash": hashlib.sha256(raw_session.encode()).hexdigest()},
    )
    row = result.mappings().one_or_none()
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    return AuthenticatedSession(
        session_id=row["sesion_id"],
        user_id=row["usuario_id"],
        role=row["role"],
        mfa_enabled=bool(row["mfa_habilitado"]),
        active_company_id=row["empresa_activa_id"],
    )


async def current_user(
    session: AsyncSession, authenticated: AuthenticatedSession
) -> SessionUserResponse:
    return await _load_user(session, authenticated.user_id, authenticated.session_id)


async def logout(session: AsyncSession, authenticated: AuthenticatedSession) -> None:
    await session.execute(_CLOSE_SESSION, {"session_id": authenticated.session_id})
