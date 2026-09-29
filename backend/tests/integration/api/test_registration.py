"""Contrato de registro de cuentas Empresa y aceptación legal atómica."""

import uuid
from collections.abc import AsyncIterator
from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client

INSERT_TEST_DOCUMENT = text(
    """
    INSERT INTO public.documento_legal (
        tipo, titulo, version, url_documento, fecha_publicacion,
        vigente_desde, estado
    ) VALUES (:type, :title, :version, :url, :today, :today, 'PUBLICADO')
    RETURNING documento_legal_id
    """
)


@pytest.fixture
async def legal_document_ids(db_session: AsyncSession) -> AsyncIterator[list[str]]:
    """Publica las dos versiones legales vigentes requeridas por el registro."""
    today = date.today()
    ids: list[str] = []
    for document_type, title, url in (
        ("TERMINOS", "Términos de prueba", "/terminos"),
        ("PRIVACIDAD", "Privacidad de prueba", "/privacidad"),
    ):
        result = await db_session.execute(
            INSERT_TEST_DOCUMENT,
            {
                "type": document_type,
                "title": title,
                "version": f"test-{uuid.uuid4().hex[:16]}",
                "url": url,
                "today": today,
            },
        )
        ids.append(str(result.scalar_one()))
    await db_session.commit()
    yield ids
    await db_session.execute(
        text("DELETE FROM public.aceptacion_legal WHERE documento_legal_id = ANY(:ids)"),
        {"ids": [uuid.UUID(value) for value in ids]},
    )
    await db_session.execute(
        text("DELETE FROM public.documento_legal WHERE documento_legal_id = ANY(:ids)"),
        {"ids": [uuid.UUID(value) for value in ids]},
    )
    await db_session.commit()


async def test_registration_creates_unverified_empresa_and_acceptances_atomically(
    migrated_database: str,
    db_session: AsyncSession,
    legal_document_ids: list[str],
) -> None:
    email = f"registro-{uuid.uuid4()}@example.org"
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = {
        "nombres": "Ana",
        "apellidos": "Prueba",
        "correo": email.upper(),
        "password": "CorrectHorseBattery123!",
        "legal_document_ids": legal_document_ids,
    }
    try:
        async with api_client(settings) as client:
            response = await client.post("/api/v1/auth/register", json=payload)

        assert response.status_code == 201
        body = response.json()
        assert body["email"] == email
        assert body["role"] == "EMPRESA"
        assert body["email_verified"] is False
        assert "password" not in body
        assert "password_hash" not in body

        user_id = uuid.UUID(body["user_id"])
        result = await db_session.execute(
            text(
                "SELECT password_hash, correo_verificado FROM public.usuario WHERE usuario_id = :id"
            ),
            {"id": user_id},
        )
        password_hash, email_verified = result.one()
        assert password_hash != payload["password"]
        assert password_hash.startswith("$argon2id$")
        assert email_verified is False

        result = await db_session.execute(
            text(
                "SELECT count(*) FROM public.aceptacion_legal "
                "WHERE usuario_id = :id AND documento_legal_id = ANY(:document_ids)"
            ),
            {"id": user_id, "document_ids": [uuid.UUID(value) for value in legal_document_ids]},
        )
        assert result.scalar_one() == 2
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.aceptacion_legal WHERE usuario_id IN "
                "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
            ),
            {"email": email.lower()},
        )
        await db_session.execute(
            text("DELETE FROM public.usuario WHERE lower(correo) = :email"),
            {"email": email.lower()},
        )
        await db_session.commit()


async def test_registration_rejects_case_insensitive_duplicate_email(
    migrated_database: str, db_session: AsyncSession, legal_document_ids: list[str]
) -> None:
    email = f"duplicado-{uuid.uuid4()}@example.org"
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = {
        "nombres": "Ana",
        "apellidos": "Prueba",
        "correo": email,
        "password": "CorrectHorseBattery123!",
        "legal_document_ids": legal_document_ids,
    }
    async with api_client(settings) as client:
        first = await client.post("/api/v1/auth/register", json=payload)
        second = await client.post(
            "/api/v1/auth/register", json={**payload, "correo": email.upper()}
        )
    await db_session.execute(
        text(
            "DELETE FROM public.aceptacion_legal WHERE usuario_id IN "
            "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
        ),
        {"email": email.lower()},
    )
    await db_session.execute(
        text("DELETE FROM public.usuario WHERE lower(correo) = :email"),
        {"email": email.lower()},
    )
    await db_session.commit()

    assert first.status_code == 201
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


@pytest.mark.parametrize(
    ("overrides", "expected_code"),
    [
        ({"password": "short"}, "PASSWORD_POLICY"),
        ({"legal_document_ids": []}, "LEGAL_ACCEPTANCE_REQUIRED"),
        ({"is_admin": True}, "VALIDATION_ERROR"),
    ],
)
async def test_registration_rejects_weak_password_missing_acceptance_and_extra_fields(
    migrated_database: str,
    legal_document_ids: list[str],
    overrides: dict[str, object],
    expected_code: str,
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload: dict[str, object] = {
        "nombres": "Ana",
        "apellidos": "Prueba",
        "correo": f"negativo-{uuid.uuid4()}@example.org",
        "password": "CorrectHorseBattery123!",
        "legal_document_ids": legal_document_ids,
        **overrides,
    }
    async with api_client(settings) as client:
        response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code in (409, 422)
    assert response.json()["error"]["code"] == expected_code
