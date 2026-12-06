"""Validation and persistence for the public contact form."""

import hashlib
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError

ContactInterest = Literal[
    "Declaraciones del SRI",
    "Contabilidad y libros contables",
    "Facturación electrónica",
    "Nómina y roles de pago",
    "Reportes e indicadores financieros",
    "Simulador tributario",
    "Asesoría legal y contable",
    "Otro",
]
ContactRequestState = Literal["RECIBIDA", "EN_REVISION", "CONTACTADA", "CERRADA"]


class PublicContactInput(BaseModel):
    """Public request with explicit consent tied to the current privacy notice."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nombres: str = Field(min_length=1, max_length=100)
    apellidos: str = Field(min_length=1, max_length=100)
    empresa: str = Field(min_length=1, max_length=160)
    correo: str = Field(min_length=5, max_length=254)
    intereses: list[ContactInterest] = Field(default_factory=list, max_length=8)
    mensaje: str | None = Field(default=None, max_length=2000)
    documento_privacidad_id: UUID
    consentimiento_privacidad: Literal[True]

    @field_validator("correo")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", normalized):
            raise ValueError("Ingresa un correo electrónico válido.")
        return normalized

    @field_validator("intereses")
    @classmethod
    def reject_duplicate_interests(cls, value: list[ContactInterest]) -> list[ContactInterest]:
        if len(set(value)) != len(value):
            raise ValueError("No repitas el mismo interés.")
        return value

    @field_validator("mensaje")
    @classmethod
    def normalize_message(cls, value: str | None) -> str | None:
        normalized = value.strip() if value else ""
        return normalized or None


class PublicContactReceipt(BaseModel):
    solicitud_id: UUID
    estado: ContactRequestState
    recibida_en: datetime
    correo_notificado: Literal[False] = False


@dataclass(frozen=True)
class PersistedContactReceipt:
    receipt: PublicContactReceipt
    created: bool


def payload_digest(payload: PublicContactInput) -> str:
    canonical = json.dumps(
        payload.model_dump(mode="json"),
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


_CURRENT_PRIVACY_DOCUMENT = text(
    "WITH current_document AS ("
    "SELECT documento_legal_id FROM public.documento_legal "
    "WHERE tipo='PRIVACIDAD' AND estado='PUBLICADO' "
    "AND (fecha_publicacion IS NULL OR fecha_publicacion<=CURRENT_DATE) "
    "AND (vigente_desde IS NULL OR vigente_desde<=CURRENT_DATE) "
    "AND (vigente_hasta IS NULL OR vigente_hasta>=CURRENT_DATE) "
    "ORDER BY vigente_desde DESC NULLS LAST,fecha_publicacion DESC NULLS LAST,"
    "created_at DESC,documento_legal_id DESC LIMIT 1) "
    "SELECT documento_legal_id FROM current_document WHERE documento_legal_id=:document_id"
)
_FIND_BY_IDEMPOTENCY_KEY = text(
    "SELECT solicitud_id,estado,created_at,payload_sha256 FROM public.solicitud_contacto_publica "
    "WHERE clave_idempotencia=:idempotency_key"
)
_INSERT_CONTACT_REQUEST = text(
    "INSERT INTO public.solicitud_contacto_publica ("
    "solicitud_id,clave_idempotencia,payload_sha256,nombres,apellidos,empresa,correo,"
    "intereses,mensaje,documento_privacidad_id,consentimiento_en,estado,created_at,updated_at) "
    "VALUES (:request_id,:idempotency_key,:payload_sha256,:nombres,:apellidos,:empresa,:correo,"
    "CAST(:intereses AS jsonb),:mensaje,:privacy_document_id,now(),'RECIBIDA',now(),now()) "
    "ON CONFLICT (clave_idempotencia) DO NOTHING "
    "RETURNING solicitud_id,estado,created_at,payload_sha256"
)


def _receipt(row: Mapping[str, Any]) -> PublicContactReceipt:
    return PublicContactReceipt(
        solicitud_id=row["solicitud_id"],
        estado=row["estado"],
        recibida_en=row["created_at"],
    )


def _assert_same_request(row: Mapping[str, Any], digest: str) -> None:
    if row["payload_sha256"] != digest:
        raise ConflictError(
            "IDEMPOTENCY_KEY_REUSED",
            "Esta consulta ya se registró con otros datos. "
            "Actualiza la página para intentarlo de nuevo.",
        )


async def persist_public_contact_request(
    session: AsyncSession,
    payload: PublicContactInput,
    idempotency_key: UUID,
) -> PersistedContactReceipt:
    digest = payload_digest(payload)
    existing = (
        (
            await session.execute(
                _FIND_BY_IDEMPOTENCY_KEY,
                {"idempotency_key": idempotency_key},
            )
        )
        .mappings()
        .one_or_none()
    )
    if existing is not None:
        existing_row = dict(existing)
        _assert_same_request(existing_row, digest)
        return PersistedContactReceipt(_receipt(existing_row), created=False)

    current_document_id = await session.scalar(
        _CURRENT_PRIVACY_DOCUMENT,
        {"document_id": payload.documento_privacidad_id},
    )
    if current_document_id is None:
        raise ConflictError(
            "PRIVACY_NOTICE_CHANGED",
            "La Política de Privacidad cambió. Revísala y acepta la versión vigente "
            "antes de enviar.",
        )

    inserted = (
        (
            await session.execute(
                _INSERT_CONTACT_REQUEST,
                {
                    "request_id": uuid4(),
                    "idempotency_key": idempotency_key,
                    "payload_sha256": digest,
                    "nombres": payload.nombres,
                    "apellidos": payload.apellidos,
                    "empresa": payload.empresa,
                    "correo": payload.correo,
                    "intereses": json.dumps(payload.intereses, ensure_ascii=False),
                    "mensaje": payload.mensaje,
                    "privacy_document_id": payload.documento_privacidad_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if inserted is not None:
        return PersistedContactReceipt(_receipt(dict(inserted)), created=True)

    existing = (
        (
            await session.execute(
                _FIND_BY_IDEMPOTENCY_KEY,
                {"idempotency_key": idempotency_key},
            )
        )
        .mappings()
        .one_or_none()
    )
    if existing is None:
        raise ConflictError(
            "CONTACT_REQUEST_NOT_RECORDED",
            "No pudimos confirmar el registro de tu consulta. Intenta nuevamente.",
        )
    existing_row = dict(existing)
    _assert_same_request(existing_row, digest)
    return PersistedContactReceipt(_receipt(existing_row), created=False)
