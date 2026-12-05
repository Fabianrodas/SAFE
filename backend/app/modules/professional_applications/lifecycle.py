"""Authorized transitions and account provisioning for collaborator applications."""

import asyncio
import hashlib
import secrets
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
    UnprocessableError,
)
from app.modules.identity.registration import PASSWORD_HASHER, is_duplicate_email_violation

ApplicationStatus = Literal["EN_REVISION", "APROBADA", "RECHAZADA"]

_ADMIN_ACTOR = text(
    "SELECT true FROM public.usuario u JOIN public.rol r USING(rol_id) "
    "WHERE u.usuario_id=:actor_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL "
    "AND r.codigo='ADMIN' AND r.activo"
)
_LOCK_APPLICATION = text(
    "SELECT p.*,coalesce((SELECT a.storage_key FROM public.postulacion_archivo a "
    "WHERE a.postulacion_id=p.postulacion_id AND a.tipo='CV'),p.cv_url) AS cv_locator "
    ",coalesce((SELECT a.storage_key FROM public.postulacion_archivo a "
    "WHERE a.postulacion_id=p.postulacion_id AND a.tipo='CREDENCIAL'),"
    "p.archivo_credencial_url) AS credential_locator "
    ",(SELECT a.storage_key FROM public.postulacion_archivo a "
    "WHERE a.postulacion_id=p.postulacion_id AND a.tipo='FOTO') AS photo_locator "
    "FROM public.postulacion_profesional p WHERE p.postulacion_id=:id FOR UPDATE OF p"
)
_FIND_EMAIL = text("SELECT true FROM public.usuario WHERE lower(correo)=:email LIMIT 1")
_COLLABORATOR_ROLE = text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR' AND activo")
_INSERT_USER = text(
    "INSERT INTO public.usuario "
    "(rol_id,nombres,apellidos,correo,telefono,pais,ciudad,password_hash,"
    "correo_verificado,estado) "
    "VALUES (:role_id,:first_name,:last_name,:email,:phone,:country,:city,:password_hash,"
    "false,'INACTIVO') RETURNING usuario_id"
)
_INSERT_COLLABORATOR = text(
    "INSERT INTO public.colaborador "
    "(usuario_id,postulacion_id,area_especializacion,profesion,trabajo_actual,cv_url,"
    "numero_licencia,entidad_emisora,archivo_credencial_url,foto_perfil_url,"
    "descripcion_profesional,modalidad_atencion,pais_atencion,ciudad_atencion,"
    "tarifa_referencial,cv_visible,estado_disponibilidad,visible_marketplace,estado,approved_at) "
    "VALUES (:user_id,:application_id,:area,:profession,:work,:cv_locator,:license,:issuer,"
    ":credential_locator,:photo_locator,:description,"
    "CAST(:modality AS public.modalidad_atencion_enum),:country,:city,:fee,false,"
    "'NO_DISPONIBLE',false,'INACTIVO',now()) RETURNING colaborador_id"
)
_INSERT_ACTIVATION_TOKEN = text(
    "INSERT INTO public.token_usuario(usuario_id,tipo,token_hash,expires_at) "
    "VALUES (:user_id,'ACTIVACION_COLABORADOR',:token_hash,"
    "now()+make_interval(mins=>:ttl_minutes))"
)
_FIND_PENDING_ACTIVATION = text(
    "SELECT u.usuario_id,p.correo FROM public.postulacion_profesional p "
    "JOIN public.usuario u ON lower(u.correo)=lower(p.correo) "
    "JOIN public.rol r USING(rol_id) "
    "JOIN public.colaborador c ON c.usuario_id=u.usuario_id "
    "AND c.postulacion_id=p.postulacion_id "
    "WHERE p.postulacion_id=:id AND p.estado='APROBADA' AND r.codigo='COLABORADOR' "
    "AND r.activo AND u.estado='INACTIVO' AND u.correo_verificado=false "
    "AND u.deleted_at IS NULL AND c.estado='INACTIVO' FOR UPDATE OF u,c"
)
_REVOKE_ACTIVATION_TOKENS = text(
    "UPDATE public.token_usuario SET used_at=now() WHERE usuario_id=:user_id "
    "AND tipo='ACTIVACION_COLABORADOR' AND used_at IS NULL"
)
_UPDATE_APPLICATION = text(
    "UPDATE public.postulacion_profesional SET estado=:status,motivo_rechazo=:reason,"
    "reviewed_at=now() WHERE postulacion_id=:id RETURNING reviewed_at"
)


@dataclass(frozen=True)
class ActivationEmail:
    email: str
    token: str


@dataclass(frozen=True)
class ApplicationReviewResult:
    application_id: UUID
    estado: str
    reviewed_at: datetime
    activation: ActivationEmail | None


def _build_collaborator_values(
    application: Mapping[str, Any], *, user_id: UUID, application_id: UUID
) -> dict[str, Any]:
    """Keep approved application documents attached to the private collaborator record."""
    return {
        "user_id": user_id,
        "application_id": application_id,
        "area": application["area_especializacion"],
        "profession": application["especialidad_principal"]
        or application["area_especializacion"],
        "work": application["trabajo_actual"],
        "cv_locator": application["cv_locator"],
        "credential_locator": application["credential_locator"],
        "photo_locator": application["photo_locator"],
        "license": application["numero_licencia"],
        "issuer": application["entidad_emisora"],
        "description": application["descripcion_profesional"],
        "modality": application["modalidad_atencion"],
        "country": application["pais"],
        "city": application["ciudad"],
        "fee": application["tarifa_referencial"],
    }


async def resend_collaborator_activation(
    session: AsyncSession,
    application_id: UUID,
    *,
    actor_id: UUID,
    activation_ttl_minutes: int,
) -> ActivationEmail:
    """Issue a fresh activation link only for an approved, still inactive collaborator."""
    is_admin = await session.scalar(_ADMIN_ACTOR, {"actor_id": actor_id})
    if is_admin is None:
        raise ForbiddenError("ADMIN_REQUIRED", "Solo Administración puede reenviar activaciones.")
    if not 5 <= activation_ttl_minutes <= 1440:
        raise ValueError("activation_ttl_minutes must be between 5 and 1440")

    result = await session.execute(_FIND_PENDING_ACTIVATION, {"id": application_id})
    account = result.mappings().one_or_none()
    if account is None:
        raise ConflictError(
            "COLLABORATOR_ACTIVATION_NOT_PENDING",
            "La postulación no tiene una cuenta pendiente de activación.",
        )

    user_id = account["usuario_id"]
    await session.execute(_REVOKE_ACTIVATION_TOKENS, {"user_id": user_id})
    token = secrets.token_urlsafe(32)
    await session.execute(
        _INSERT_ACTIVATION_TOKEN,
        {
            "user_id": user_id,
            "token_hash": hashlib.sha256(token.encode()).hexdigest(),
            "ttl_minutes": activation_ttl_minutes,
        },
    )
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"estado": "INACTIVO"},
        after={"activation_link_resent": True},
        actor_id=actor_id,
    )
    return ActivationEmail(email=account["correo"], token=token)


async def review_professional_application(
    session: AsyncSession,
    application_id: UUID,
    *,
    actor_id: UUID,
    target_status: ApplicationStatus,
    reason: str | None,
    activation_ttl_minutes: int,
    review_evidence: str | None = None,
) -> ApplicationReviewResult:
    """Transition an application and provision access atomically after approval.

    The admin API introduced by ADM-S6-03 calls this use case inside its unit of
    work. No public endpoint accepts a target application status.
    """
    is_admin = await session.scalar(_ADMIN_ACTOR, {"actor_id": actor_id})
    if is_admin is None:
        raise ForbiddenError("ADMIN_REQUIRED", "Solo Administración puede revisar postulaciones.")
    if target_status not in ("EN_REVISION", "APROBADA", "RECHAZADA"):
        raise UnprocessableError(
            "APPLICATION_STATUS_INVALID", "El estado de revisión no es válido."
        )
    if not 5 <= activation_ttl_minutes <= 1440:
        raise ValueError("activation_ttl_minutes must be between 5 and 1440")

    rejection_reason = reason.strip() if reason is not None else None
    evidence = review_evidence.strip() if review_evidence is not None else None
    if target_status == "RECHAZADA":
        if not rejection_reason or len(rejection_reason) > 1000:
            raise UnprocessableError(
                "REJECTION_REASON_REQUIRED", "Indica un motivo de rechazo de hasta 1000 caracteres."
            )
        if review_evidence is not None:
            raise UnprocessableError(
                "APPLICATION_REVIEW_EVIDENCE_NOT_ALLOWED",
                "La evidencia de validación solo se registra al aprobar.",
            )
    elif reason is not None:
        raise UnprocessableError(
            "REJECTION_REASON_NOT_ALLOWED",
            "El motivo solo se usa cuando se rechaza la postulación.",
        )

    application = (
        (await session.execute(_LOCK_APPLICATION, {"id": application_id})).mappings().one_or_none()
    )
    if application is None:
        raise NotFoundError("PROFESSIONAL_APPLICATION_NOT_FOUND", "No encontramos la postulación.")
    if application["estado"] not in ("PENDIENTE", "EN_REVISION"):
        raise ConflictError(
            "APPLICATION_NOT_REVIEWABLE", "La postulación ya fue revisada y no admite otro cambio."
        )

    if target_status == "APROBADA" and (not evidence or len(evidence) < 10 or len(evidence) > 1000):
        raise UnprocessableError(
            "APPLICATION_REVIEW_EVIDENCE_REQUIRED",
            "Registra una evidencia breve de la revisión manual antes de aprobar.",
        )
    if target_status == "EN_REVISION" and review_evidence is not None:
        raise UnprocessableError(
            "APPLICATION_REVIEW_EVIDENCE_NOT_ALLOWED",
            "La evidencia de validación solo se registra al aprobar.",
        )

    activation: ActivationEmail | None = None
    user_id: UUID | None = None
    collaborator_id: UUID | None = None
    if target_status == "APROBADA":
        email = str(application["correo"]).strip().casefold()
        cv_locator = application["cv_locator"]
        required = (
            application["nombres"],
            application["apellidos"],
            application["telefono"],
            application["area_especializacion"],
            application["descripcion_profesional"],
            application["modalidad_atencion"],
            cv_locator,
        )
        if any(
            value is None or (isinstance(value, str) and not value.strip()) for value in required
        ):
            raise UnprocessableError(
                "APPLICATION_INCOMPLETE",
                "Completa los datos obligatorios y adjunta una hoja de vida.",
            )
        if await session.scalar(_FIND_EMAIL, {"email": email}) is not None:
            raise ConflictError(
                "EMAIL_ALREADY_REGISTERED",
                "Ese correo ya pertenece a otra cuenta y no se puede elevar de rol "
                "automáticamente.",
            )
        role_id = await session.scalar(_COLLABORATOR_ROLE)
        if role_id is None:
            raise ServiceUnavailableError(
                "IDENTITY_CATALOG_NOT_CONFIGURED", "El rol Colaborador no está configurado."
            )

        initial_secret = secrets.token_urlsafe(64)
        password_hash = await asyncio.to_thread(PASSWORD_HASHER.hash, initial_secret)
        try:
            user_id = await session.scalar(
                _INSERT_USER,
                {
                    "role_id": role_id,
                    "first_name": application["nombres"],
                    "last_name": application["apellidos"],
                    "email": email,
                    "phone": application["telefono"],
                    "country": application["pais"],
                    "city": application["ciudad"],
                    "password_hash": password_hash,
                },
            )
        except IntegrityError as exc:
            if is_duplicate_email_violation(exc):
                raise ConflictError(
                    "EMAIL_ALREADY_REGISTERED", "Ese correo ya pertenece a otra cuenta."
                ) from exc
            raise

        collaborator_id = await session.scalar(
            _INSERT_COLLABORATOR,
            _build_collaborator_values(
                application,
                user_id=user_id,
                application_id=application_id,
            ),
        )

        token = secrets.token_urlsafe(32)
        await session.execute(
            _INSERT_ACTIVATION_TOKEN,
            {
                "user_id": user_id,
                "token_hash": hashlib.sha256(token.encode()).hexdigest(),
                "ttl_minutes": activation_ttl_minutes,
            },
        )
        activation = ActivationEmail(email=email, token=token)
        await record_change(
            session,
            table="usuario",
            record_id=user_id,
            action="INSERT",
            after={
                "rol_id": str(role_id),
                "correo": email,
                "estado": "INACTIVO",
                "correo_verificado": False,
            },
            actor_id=actor_id,
        )
        await record_change(
            session,
            table="colaborador",
            record_id=collaborator_id,
            action="INSERT",
            after={
                "postulacion_id": str(application_id),
                "estado": "INACTIVO",
                "visible_marketplace": False,
                "cv_visible": False,
            },
            actor_id=actor_id,
        )

    reviewed_at = await session.scalar(
        _UPDATE_APPLICATION,
        {"id": application_id, "status": target_status, "reason": rejection_reason},
    )
    await record_change(
        session,
        table="postulacion_profesional",
        record_id=application_id,
        action="UPDATE",
        before={"estado": application["estado"], "motivo_rechazo": application["motivo_rechazo"]},
        after={
            "estado": target_status,
            "motivo_rechazo": rejection_reason,
            "evidencia_revision": evidence,
        },
        actor_id=actor_id,
    )
    return ApplicationReviewResult(
        application_id=application_id,
        estado=target_status,
        reviewed_at=reviewed_at,
        activation=activation,
    )
