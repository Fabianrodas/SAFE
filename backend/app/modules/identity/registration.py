"""Caso de uso de registro de una cuenta Empresa."""

import asyncio
import hashlib
import ipaddress
import secrets
from typing import Any
from uuid import UUID

from argon2 import PasswordHasher, Type
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, ServiceUnavailableError, UnprocessableError
from app.modules.identity.schemas import RegisterRequest
from app.modules.legal.documents import current_legal_documents

PASSWORD_HASHER = PasswordHasher(type=Type.ID)
REQUIRED_LEGAL_TYPES = {"TERMINOS", "PRIVACIDAD"}

_FIND_DUPLICATE_EMAIL = text("SELECT true FROM public.usuario WHERE lower(correo) = :email LIMIT 1")
_FIND_COMPANY_ROLE = text("SELECT rol_id FROM public.rol WHERE codigo = 'EMPRESA' AND activo")
_INSERT_USER = text(
    """
    INSERT INTO public.usuario
        (rol_id, nombres, apellidos, correo, password_hash, correo_verificado, estado)
    VALUES
        (:role_id, :first_name, :last_name, :email, :password_hash, false, 'ACTIVO')
    RETURNING usuario_id
    """
)
_INSERT_COMPANY_ONBOARDING = text(
    "INSERT INTO public.onboarding_empresa (usuario_id,estado) "
    "VALUES (:user_id,'PENDIENTE_TOUR')"
)
_INSERT_LEGAL_ACCEPTANCE = text(
    """
    INSERT INTO public.aceptacion_legal
        (usuario_id, documento_legal_id, direccion_ip, user_agent)
    VALUES (:user_id, :document_id, CAST(:ip AS inet), :user_agent)
    """
)
_INSERT_EMAIL_TOKEN = text(
    """
    INSERT INTO public.token_usuario (usuario_id, tipo, token_hash, expires_at)
    VALUES (:user_id, 'VERIFICACION_CORREO', :token_hash,
            now() + make_interval(mins => :ttl_minutes))
    """
)


async def _hash_password(password: str) -> str:
    """Ejecuta Argon2 fuera del event loop para mantener la API responsiva."""
    return await asyncio.to_thread(PASSWORD_HASHER.hash, password)


def _client_ip(value: str | None) -> str | None:
    if value is None:
        return None
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


async def register_company_user(
    session: AsyncSession,
    payload: RegisterRequest,
    *,
    client_ip: str | None,
    user_agent: str | None,
    token_ttl_minutes: int,
) -> tuple[UUID, str, str]:
    password = payload.password.get_secret_value()
    if len(password) < 12 or len(password) > 128:
        raise UnprocessableError(
            "PASSWORD_POLICY",
            "La contraseña debe tener entre 12 y 128 caracteres.",
            field_errors={"password": ["Usa una frase de al menos 12 caracteres."]},
        )

    legal_documents = await current_legal_documents(session)
    required_documents = {
        document.type: document
        for document in legal_documents
        if document.type in REQUIRED_LEGAL_TYPES
    }
    if set(required_documents) != REQUIRED_LEGAL_TYPES:
        raise ServiceUnavailableError(
            "LEGAL_DOCUMENTS_NOT_CONFIGURED",
            "Los documentos legales vigentes todavía no están configurados.",
        )

    requested_document_ids = payload.legal_document_ids
    expected_document_ids = {document.id for document in required_documents.values()}
    if (
        len(requested_document_ids) != len(set(requested_document_ids))
        or set(requested_document_ids) != expected_document_ids
    ):
        raise UnprocessableError(
            "LEGAL_ACCEPTANCE_REQUIRED",
            "Debes aceptar las versiones vigentes de Términos y Privacidad.",
            field_errors={"legal_document_ids": ["Acepta ambos documentos vigentes."]},
        )

    email = str(payload.correo).strip().casefold()
    duplicate = await session.scalar(_FIND_DUPLICATE_EMAIL, {"email": email})
    if duplicate is not None:
        raise ConflictError("EMAIL_ALREADY_REGISTERED", "Este correo ya está registrado.")

    role_id = await session.scalar(_FIND_COMPANY_ROLE)
    if role_id is None:
        raise ServiceUnavailableError(
            "IDENTITY_CATALOG_NOT_CONFIGURED", "Los roles de identidad no están configurados."
        )

    password_hash = await _hash_password(password)
    result = await session.execute(
        _INSERT_USER,
        {
            "role_id": role_id,
            "first_name": payload.nombres,
            "last_name": payload.apellidos,
            "email": email,
            "password_hash": password_hash,
        },
    )
    user_id = result.scalar_one()
    await session.execute(_INSERT_COMPANY_ONBOARDING, {"user_id": user_id})

    verification_token = secrets.token_urlsafe(32)
    await session.execute(
        _INSERT_EMAIL_TOKEN,
        {
            "user_id": user_id,
            "token_hash": hashlib.sha256(verification_token.encode()).hexdigest(),
            "ttl_minutes": token_ttl_minutes,
        },
    )

    ip = _client_ip(client_ip)
    for document_id in expected_document_ids:
        await session.execute(
            _INSERT_LEGAL_ACCEPTANCE,
            {
                "user_id": user_id,
                "document_id": document_id,
                "ip": ip,
                "user_agent": user_agent[:1000] if user_agent else None,
            },
        )

    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="INSERT",
        after={
            "rol_id": str(role_id),
            "correo": email,
            "correo_verificado": False,
            "estado": "ACTIVO",
        },
    )
    return user_id, email, verification_token


def is_duplicate_email_violation(exc: Exception) -> bool:
    """Reconoce la restricción concurrente de correo único en ambos drivers."""
    original: Any = getattr(exc, "orig", None)
    constraint = getattr(original, "constraint_name", None)
    if constraint is None:
        constraint = getattr(getattr(original, "diag", None), "constraint_name", None)
    return constraint == "uq_usuario_correo_lower"
