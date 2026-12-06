"""Public contact requests are persisted, consented and safe to retry."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client

_PRIVACY_DOCUMENT_ID = "00000000-0000-4000-8000-000000000002"


def contact_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "nombres": "María",
        "apellidos": "Cedeño",
        "empresa": "Mi Empresa S.A.",
        "correo": "MARIA@EMPRESA.EC",
        "intereses": ["Declaraciones del SRI", "Otro"],
        "mensaje": "Quiero conocer los planes.",
        "documento_privacidad_id": _PRIVACY_DOCUMENT_ID,
        "consentimiento_privacidad": True,
    }
    payload.update(overrides)
    return payload


async def _csrf_token(client) -> str:
    response = await client.get("/api/v1/security/csrf-token")
    assert response.status_code == 200
    return response.json()["csrf_token"]


@pytest.mark.asyncio
async def test_contact_request_is_saved_once_and_retry_returns_same_receipt(
    migrated_database: str, db_session: AsyncSession
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    idempotency_key = uuid4()
    async with api_client(settings) as client:
        headers = {
            "Idempotency-Key": str(idempotency_key),
            "X-CSRF-Token": await _csrf_token(client),
        }
        first = await client.post(
            "/api/v1/public/contact-requests",
            json=contact_payload(),
            headers=headers,
        )
        retry = await client.post(
            "/api/v1/public/contact-requests",
            json=contact_payload(correo="maria@empresa.ec"),
            headers=headers,
        )
        changed_retry = await client.post(
            "/api/v1/public/contact-requests",
            json=contact_payload(mensaje="Otro mensaje."),
            headers=headers,
        )

    assert first.status_code == 201, first.text
    assert retry.status_code == 200, retry.text
    assert retry.json()["solicitud_id"] == first.json()["solicitud_id"]
    assert first.json()["estado"] == "RECIBIDA"
    assert first.json()["correo_notificado"] is False
    assert changed_retry.status_code == 409
    assert changed_retry.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"

    row = (
        (
            await db_session.execute(
                text(
                    "SELECT nombres,correo,estado,documento_privacidad_id,consentimiento_en "
                    "FROM public.solicitud_contacto_publica WHERE clave_idempotencia=:key"
                ),
                {"key": idempotency_key},
            )
        )
        .mappings()
        .one()
    )
    assert row["nombres"] == "María"
    assert row["correo"] == "maria@empresa.ec"
    assert row["estado"] == "RECIBIDA"
    assert row["documento_privacidad_id"] == UUID(_PRIVACY_DOCUMENT_ID)
    assert row["consentimiento_en"] is not None
    await db_session.execute(
        text("DELETE FROM public.solicitud_contacto_publica WHERE clave_idempotencia=:key"),
        {"key": idempotency_key},
    )
    await db_session.commit()


@pytest.mark.asyncio
async def test_contact_request_requires_consent_and_the_current_privacy_notice(
    migrated_database: str, db_session: AsyncSession
) -> None:
    existing_count = await db_session.scalar(
        text("SELECT count(*) FROM public.solicitud_contacto_publica")
    )
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings) as client:
        headers = {
            "Idempotency-Key": str(uuid4()),
            "X-CSRF-Token": await _csrf_token(client),
        }
        missing_consent = await client.post(
            "/api/v1/public/contact-requests",
            json=contact_payload(consentimiento_privacidad=False),
            headers=headers,
        )
        stale_notice = await client.post(
            "/api/v1/public/contact-requests",
            json=contact_payload(documento_privacidad_id=str(uuid4())),
            headers={**headers, "Idempotency-Key": str(uuid4())},
        )

    assert missing_consent.status_code == 422
    assert stale_notice.status_code == 409
    assert stale_notice.json()["error"]["code"] == "PRIVACY_NOTICE_CHANGED"
    count_after = await db_session.scalar(
        text("SELECT count(*) FROM public.solicitud_contacto_publica")
    )
    assert count_after == existing_count
