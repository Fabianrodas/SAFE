"""Casos de uso del perfil, preferencias y configuracion MFA."""

import hashlib
import secrets
from datetime import date
from typing import cast
from urllib.parse import quote
from uuid import UUID

from sqlalchemy import column, table, text, update
from sqlalchemy.engine import RowMapping
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.config import Settings
from app.core.errors import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    ServiceUnavailableError,
    UnauthenticatedError,
)
from app.modules.identity.email import EmailAdapter
from app.modules.identity.registration import is_duplicate_email_violation
from app.modules.identity.schemas import (
    AccountPatchRequest,
    AccountResponse,
    MfaCodeRequest,
    MfaDisableRequest,
    MfaSetupRequest,
    MfaSetupResponse,
    PreferencesPatchRequest,
    PreferencesResponse,
)
from app.modules.identity.sessions import _verify_password
from app.modules.identity.totp import new_secret, valid_totp_step
from app.modules.notifications.outbox import enqueue_outbox_event

_USER_TABLE = table(
    "usuario",
    column("usuario_id"),
    column("nombres"),
    column("apellidos"),
    column("correo"),
    column("correo_verificado"),
    column("telefono"),
    column("pais"),
    column("ciudad"),
    schema="public",
)

_ACCOUNT = text(
    """
    SELECT usuario_id, nombres, apellidos, correo, correo_verificado,
           telefono, pais, ciudad, mfa_habilitado, password_hash
    FROM public.usuario WHERE usuario_id=:user_id
      AND estado='ACTIVO' AND deleted_at IS NULL
    """
)
_DEFAULT_PREFERENCES = {
    "notificaciones_internas": True,
    "notificaciones_correo": True,
    "recordatorios_tributarios": True,
    "notificaciones_contacto": True,
    "notificaciones_suscripcion": True,
    "frecuencia_resumen": "SEMANAL",
    "modo_guiado": True,
}
_PREFERENCE_COLUMNS = tuple(_DEFAULT_PREFERENCES)
_PREFERENCES = text(
    """
    SELECT preferencia_id, notificaciones_internas, notificaciones_correo,
           recordatorios_tributarios, notificaciones_contacto,
           notificaciones_suscripcion, frecuencia_resumen::text AS frecuencia_resumen,
           modo_guiado
    FROM public.preferencia_usuario WHERE usuario_id=:user_id
    """
)
_INSERT_PREFERENCES = text(
    """
    INSERT INTO public.preferencia_usuario (usuario_id)
    VALUES (:user_id) ON CONFLICT (usuario_id) DO NOTHING
    """
)
_UPSERT_PREFERENCES = text(
    """
    INSERT INTO public.preferencia_usuario (
        usuario_id, notificaciones_internas, notificaciones_correo,
        recordatorios_tributarios, notificaciones_contacto,
        notificaciones_suscripcion, frecuencia_resumen, modo_guiado
    ) VALUES (
        :user_id, :notificaciones_internas, :notificaciones_correo,
        :recordatorios_tributarios, :notificaciones_contacto,
        :notificaciones_suscripcion, CAST(:frecuencia_resumen AS public.frecuencia_resumen_enum),
        :modo_guiado
    ) ON CONFLICT (usuario_id) DO UPDATE SET
        notificaciones_internas=excluded.notificaciones_internas,
        notificaciones_correo=excluded.notificaciones_correo,
        recordatorios_tributarios=excluded.recordatorios_tributarios,
        notificaciones_contacto=excluded.notificaciones_contacto,
        notificaciones_suscripcion=excluded.notificaciones_suscripcion,
        frecuencia_resumen=excluded.frecuencia_resumen,
        modo_guiado=excluded.modo_guiado
    RETURNING preferencia_id, notificaciones_internas, notificaciones_correo,
        recordatorios_tributarios, notificaciones_contacto,
        notificaciones_suscripcion, frecuencia_resumen::text AS frecuencia_resumen,
        modo_guiado
    """
)
_MFA_SECRET = text(
    "SELECT pgp_sym_decrypt(mfa_secret_enc, :key) FROM public.usuario "
    "WHERE usuario_id=:user_id AND mfa_secret_enc IS NOT NULL"
)
_ACCOUNT_ROLE = text(
    "SELECT r.codigo FROM public.usuario u JOIN public.rol r ON r.rol_id=u.rol_id "
    "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
)
_SETUP_MFA = text(
    "UPDATE public.usuario SET mfa_secret_enc=pgp_sym_encrypt(:secret, :key, "
    "'cipher-algo=aes256'), mfa_last_used_step=NULL, updated_at=now() "
    "WHERE usuario_id=:user_id AND mfa_habilitado=false RETURNING usuario_id"
)
_ENABLE_MFA = text(
    "UPDATE public.usuario SET mfa_habilitado=true, mfa_last_used_step=:step, updated_at=now() "
    "WHERE usuario_id=:user_id AND mfa_secret_enc IS NOT NULL AND mfa_habilitado=false "
    "RETURNING usuario_id"
)
_DISABLE_MFA = text(
    "UPDATE public.usuario SET mfa_habilitado=false, mfa_secret_enc=NULL, "
    "mfa_last_used_step=NULL, updated_at=now() "
    "WHERE usuario_id=:user_id AND mfa_habilitado=true RETURNING usuario_id"
)
_REVOKE_ALL_SESSIONS = text(
    "UPDATE public.sesion_usuario SET revocada=true, fecha_cierre=coalesce(fecha_cierre,now()) "
    "WHERE usuario_id=:user_id AND revocada=false AND fecha_cierre IS NULL"
)


def _encryption_key(settings: Settings) -> str:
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


def _account_response(row: RowMapping) -> AccountResponse:
    return AccountResponse.model_validate(
        {
            "user_id": row["usuario_id"],
            "nombres": row["nombres"],
            "apellidos": row["apellidos"],
            "email": row["correo"],
            "email_verified": row["correo_verificado"],
            "telefono": row["telefono"] or "",
            "pais": row["pais"] or "",
            "ciudad": row["ciudad"] or "",
            "mfa_enabled": row["mfa_habilitado"],
        }
    )


async def read_account(session: AsyncSession, user_id: UUID) -> AccountResponse:
    row = (await session.execute(_ACCOUNT, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesion para continuar.")
    return _account_response(row)


async def update_account(
    session: AsyncSession,
    user_id: UUID,
    payload: AccountPatchRequest,
    *,
    settings: Settings,
    email_adapter: EmailAdapter | None,
) -> tuple[AccountResponse, bool]:
    row = (await session.execute(_ACCOUNT, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesion para continuar.")
    updates = payload.model_dump(exclude_unset=True, exclude={"password"})
    if not updates:
        raise BadRequestError("ACCOUNT_PATCH_EMPTY", "Indica al menos un campo para guardar.")
    if any(
        field in updates and updates[field] is None for field in ("nombres", "apellidos", "correo")
    ):
        raise BadRequestError(
            "ACCOUNT_FIELD_REQUIRED", "Nombres, apellidos y correo son obligatorios."
        )

    current_email = row["correo"]
    next_email = str(updates.get("correo", current_email)).strip().casefold()
    email_changed = next_email != current_email
    before: dict[str, object] = {}
    after: dict[str, object] = {}
    db_updates = dict(updates)
    if email_changed:
        if payload.password is None or not await _verify_password(
            row["password_hash"], payload.password.get_secret_value()
        ):
            raise UnauthenticatedError("CURRENT_PASSWORD_INVALID", "Confirma tu contraseña actual.")
        if email_adapter is None:
            raise ServiceUnavailableError(
                "EMAIL_DELIVERY_NOT_CONFIGURED", "El envío de correo no está configurado."
            )
        before["correo_verificado"] = bool(row["correo_verificado"])
        db_updates["correo"] = next_email
        db_updates["correo_verificado"] = False
        verification_token = secrets.token_urlsafe(32)
        await session.execute(
            text(
                # Todo enlace pendiente (verificación, recuperación) apuntaba al correo
                # anterior: deja de servir al cambiarlo.
                "UPDATE public.token_usuario SET used_at=now() WHERE usuario_id=:id "
                "AND used_at IS NULL"
            ),
            {"id": user_id},
        )
        await session.execute(
            text(
                "INSERT INTO public.token_usuario (usuario_id,tipo,token_hash,expires_at) "
                "VALUES (:id,'VERIFICACION_CORREO',:hash,"
                "now()+make_interval(mins => :ttl))"
            ),
            {
                "id": user_id,
                "hash": hashlib.sha256(verification_token.encode()).hexdigest(),
                "ttl": settings.email_verification_ttl_minutes,
            },
        )
        await email_adapter.send_verification(email=next_email, token=verification_token)
        await session.execute(_REVOKE_ALL_SESSIONS, {"user_id": user_id})
        after["correo_verificado"] = False

    allowed = {"nombres", "apellidos", "correo", "telefono", "pais", "ciudad", "correo_verificado"}
    db_updates = {key: value for key, value in db_updates.items() if key in allowed}
    try:
        await session.execute(
            update(_USER_TABLE).where(_USER_TABLE.c.usuario_id == user_id).values(**db_updates)
        )
    except IntegrityError as exc:
        if is_duplicate_email_violation(exc):
            raise ConflictError(
                "EMAIL_ALREADY_REGISTERED", "Este correo ya esta registrado."
            ) from exc
        raise

    for key, value in updates.items():
        if key != "correo" or email_changed:
            before[key] = row[key]
            after[key] = "[actualizado]" if key == "correo" else value
    if not before:
        before = {key: row[key] for key in updates}
        after = updates
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before=before,
        after=after,
        actor_id=user_id,
    )
    return await read_account(session, user_id), email_changed


async def read_preferences(session: AsyncSession, user_id: UUID) -> PreferencesResponse:
    await session.execute(_INSERT_PREFERENCES, {"user_id": user_id})
    row = (await session.execute(_PREFERENCES, {"user_id": user_id})).mappings().one()
    return PreferencesResponse.model_validate(dict(row))


async def update_preferences(
    session: AsyncSession, user_id: UUID, payload: PreferencesPatchRequest
) -> PreferencesResponse:
    current = (await read_preferences(session, user_id)).model_dump()
    updates = payload.model_dump(exclude_unset=True, exclude_none=True)
    if not updates:
        raise BadRequestError(
            "PREFERENCES_PATCH_EMPTY", "Indica al menos una preferencia para guardar."
        )
    reminders_were_enabled = bool(
        current["notificaciones_internas"] and current["recordatorios_tributarios"]
    )
    values = {**current, **updates, "user_id": user_id}
    row = (await session.execute(_UPSERT_PREFERENCES, values)).mappings().one()
    await record_change(
        session,
        table="preferencia_usuario",
        record_id=row["preferencia_id"],
        action="UPDATE",
        before=current,
        after={**current, **updates},
        actor_id=user_id,
    )
    preferences = PreferencesResponse.model_validate(dict(row))
    reminders_are_enabled = (
        preferences.notificaciones_internas and preferences.recordatorios_tributarios
    )
    if reminders_are_enabled and not reminders_were_enabled:
        as_of = date.today()
        await enqueue_outbox_event(
            session,
            event_type="notification.reminders_requested",
            idempotency_key=f"reminder-sweep:{user_id}:{as_of.isoformat()}",
            payload={"user_id": str(user_id), "as_of": as_of.isoformat()},
        )
    return preferences


async def setup_mfa(
    session: AsyncSession,
    user_id: UUID,
    payload: MfaSetupRequest,
    settings: Settings,
) -> MfaSetupResponse:
    key = _encryption_key(settings)
    row = (await session.execute(_ACCOUNT, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesion para continuar.")
    if not await _verify_password(row["password_hash"], payload.password.get_secret_value()):
        raise UnauthenticatedError(
            "CURRENT_PASSWORD_INVALID", "La contraseña actual no es correcta."
        )
    if row["mfa_habilitado"]:
        raise ConflictError("MFA_ALREADY_ENABLED", "La autenticación en dos pasos ya está activa.")

    secret = new_secret()
    stored = await session.scalar(_SETUP_MFA, {"user_id": user_id, "secret": secret, "key": key})
    if stored is None:
        raise ConflictError("MFA_ALREADY_ENABLED", "La autenticación en dos pasos ya está activa.")
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"mfa_habilitado": False},
        after={"mfa_setup_pending": True},
        actor_id=user_id,
    )
    label = quote(row["correo"], safe="")
    issuer = quote("SAFE", safe="")
    return MfaSetupResponse(
        secret=secret,
        otpauth_uri=f"otpauth://totp/{issuer}:{label}?secret={secret}&issuer={issuer}&algorithm=SHA1&digits=6&period=30",
    )


async def _get_mfa_secret(session: AsyncSession, user_id: UUID, settings: Settings) -> str:
    secret = await session.scalar(
        _MFA_SECRET, {"user_id": user_id, "key": _encryption_key(settings)}
    )
    if not secret:
        raise ConflictError(
            "MFA_SETUP_REQUIRED", "Configura primero la autenticación en dos pasos."
        )
    return cast(str, secret)


async def enable_mfa(
    session: AsyncSession, user_id: UUID, payload: MfaCodeRequest, settings: Settings
) -> None:
    secret = await _get_mfa_secret(session, user_id, settings)
    step = valid_totp_step(secret, payload.code)
    if step is None:
        raise UnauthenticatedError("MFA_INVALID_CODE", "El código de autenticación no es válido.")
    enabled = await session.scalar(_ENABLE_MFA, {"user_id": user_id, "step": step})
    if enabled is None:
        raise ConflictError("MFA_ALREADY_ENABLED", "La autenticación en dos pasos ya está activa.")
    await session.execute(_REVOKE_ALL_SESSIONS, {"user_id": user_id})
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"mfa_habilitado": False},
        after={"mfa_habilitado": True},
        actor_id=user_id,
    )


async def disable_mfa(
    session: AsyncSession,
    user_id: UUID,
    payload: MfaDisableRequest,
    settings: Settings,
) -> None:
    role = await session.scalar(_ACCOUNT_ROLE, {"user_id": user_id})
    if role == "ADMIN":
        raise ForbiddenError(
            "ADMIN_MFA_ENFORCED",
            "La autenticación en dos pasos es obligatoria para administradores.",
        )
    secret = await _get_mfa_secret(session, user_id, settings)
    step = valid_totp_step(secret, payload.code)
    if step is None:
        raise UnauthenticatedError("MFA_INVALID_CODE", "El código de autenticación no es válido.")
    row = (await session.execute(_ACCOUNT, {"user_id": user_id})).mappings().one()
    if not row["mfa_habilitado"] or not await _verify_password(
        row["password_hash"], payload.password.get_secret_value()
    ):
        raise UnauthenticatedError(
            "CURRENT_PASSWORD_INVALID", "Confirma tus credenciales actuales."
        )
    consumed_step = await session.scalar(
        text(
            "UPDATE public.usuario SET mfa_last_used_step=:step "
            "WHERE usuario_id=:id AND mfa_habilitado=true "
            "AND (mfa_last_used_step IS NULL OR mfa_last_used_step < :step) RETURNING usuario_id"
        ),
        {"id": user_id, "step": step},
    )
    if consumed_step is None:
        raise UnauthenticatedError("MFA_INVALID_CODE", "El código de autenticación no es válido.")
    await session.execute(_DISABLE_MFA, {"user_id": user_id})
    await session.execute(_REVOKE_ALL_SESSIONS, {"user_id": user_id})
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"mfa_habilitado": True},
        after={"mfa_habilitado": False},
        actor_id=user_id,
    )
