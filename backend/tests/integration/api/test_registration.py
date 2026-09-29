"""Contrato de registro de cuentas Empresa y aceptación legal atómica."""

import uuid
from collections.abc import AsyncIterator, Callable
from datetime import UTC, date, datetime
from hashlib import sha256

import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.identity.email import EmailAdapter
from tests.conftest import api_client


class CapturingEmailAdapter:
    def __init__(self) -> None:
        self.messages: list[dict[str, str]] = []

    async def send_verification(self, *, email: str, token: str) -> None:
        self.messages.append({"email": email, "token": token})


class FailingEmailAdapter:
    async def send_verification(self, *, email: str, token: str) -> None:
        raise RuntimeError("sink local simulado sin espacio")


def configure_email_capture(adapter: EmailAdapter) -> Callable[[FastAPI], None]:
    def configure(app: FastAPI) -> None:
        app.state.email_adapter = adapter

    return configure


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
    caplog: pytest.LogCaptureFixture,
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
        adapter = CapturingEmailAdapter()
        async with api_client(settings, configure_email_capture(adapter)) as client:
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
        token_result = await db_session.execute(
            text(
                "SELECT token_hash, tipo::text, expires_at, used_at "
                "FROM public.token_usuario WHERE usuario_id = :id"
            ),
            {"id": user_id},
        )
        token_hash, kind, expires_at, used_at = token_result.one()
        assert kind == "VERIFICACION_CORREO"
        assert expires_at > datetime.now(UTC)
        assert used_at is None
        assert len(adapter.messages) == 1
        raw_token = adapter.messages[0]["token"]
        assert token_hash == sha256(raw_token.encode()).hexdigest()
        assert raw_token not in token_hash
        assert raw_token not in response.text
        assert raw_token not in caplog.text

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
                "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
                "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
            ),
            {"email": email.lower()},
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
    adapter = CapturingEmailAdapter()
    async with api_client(settings, configure_email_capture(adapter)) as client:
        first = await client.post("/api/v1/auth/register", json=payload)
        second = await client.post(
            "/api/v1/auth/register", json={**payload, "correo": email.upper()}
        )
    await db_session.execute(
        text(
            "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
            "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
        ),
        {"email": email.lower()},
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


async def test_verification_is_single_use_and_sets_verified_at(
    migrated_database: str,
    db_session: AsyncSession,
    legal_document_ids: list[str],
) -> None:
    email = f"verificacion-{uuid.uuid4()}@example.org"
    settings = Settings(_env_file=None, database_url=migrated_database)
    adapter = CapturingEmailAdapter()
    payload = {
        "nombres": "Eva",
        "apellidos": "Verificada",
        "correo": email,
        "password": "CorrectHorseBattery123!",
        "legal_document_ids": legal_document_ids,
    }
    try:
        async with api_client(settings, configure_email_capture(adapter)) as client:
            created = await client.post("/api/v1/auth/register", json=payload)
            assert created.status_code == 201
            assert len(adapter.messages) == 1
            token = adapter.messages[0]["token"]
            first = await client.post("/api/v1/auth/verify-email", json={"token": token})
            second = await client.post("/api/v1/auth/verify-email", json={"token": token})

        assert first.status_code == 200
        assert first.json() == {"email_verified": True}
        assert second.status_code == 400
        assert second.json()["error"]["code"] == "EMAIL_TOKEN_INVALID"
        result = await db_session.execute(
            text(
                "SELECT u.correo_verificado, t.used_at "
                "FROM public.usuario u JOIN public.token_usuario t USING (usuario_id) "
                "WHERE lower(u.correo) = :email"
            ),
            {"email": email},
        )
        verified, used_at = result.one()
        assert verified is True
        assert used_at is not None
        audit = await db_session.execute(
            text(
                "SELECT valores_anteriores, valores_nuevos FROM public.auditoria_cambio "
                "WHERE tabla_afectada = 'usuario' AND registro_id = "
                "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email) "
                "ORDER BY created_at DESC LIMIT 1"
            ),
            {"email": email},
        )
        assert audit.one() == ({"correo_verificado": False}, {"correo_verificado": True})
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
                "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
            ),
            {"email": email.lower()},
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


async def test_verification_rejects_expired_token(
    migrated_database: str,
    db_session: AsyncSession,
    legal_document_ids: list[str],
) -> None:
    email = f"expirada-{uuid.uuid4()}@example.org"
    settings = Settings(_env_file=None, database_url=migrated_database)
    adapter = CapturingEmailAdapter()
    payload = {
        "nombres": "Eva",
        "apellidos": "Expirada",
        "correo": email,
        "password": "CorrectHorseBattery123!",
        "legal_document_ids": legal_document_ids,
    }
    try:
        async with api_client(settings, configure_email_capture(adapter)) as client:
            created = await client.post("/api/v1/auth/register", json=payload)
            assert created.status_code == 201
            token = adapter.messages[0]["token"]
            await db_session.execute(
                text(
                    "UPDATE public.token_usuario "
                    "SET created_at = now() - interval '1 day', "
                    "expires_at = now() - interval '1 second' "
                    "WHERE token_hash = :hash"
                ),
                {"hash": sha256(token.encode()).hexdigest()},
            )
            await db_session.commit()
            response = await client.post("/api/v1/auth/verify-email", json={"token": token})

        assert response.status_code == 400
        assert response.json()["error"]["code"] == "EMAIL_TOKEN_INVALID"
        verified = await db_session.scalar(
            text("SELECT correo_verificado FROM public.usuario WHERE lower(correo) = :email"),
            {"email": email.lower()},
        )
        assert verified is False
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
                "(SELECT usuario_id FROM public.usuario WHERE lower(correo) = :email)"
            ),
            {"email": email.lower()},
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


async def test_registration_rolls_back_if_local_email_delivery_fails(
    migrated_database: str,
    db_session: AsyncSession,
    legal_document_ids: list[str],
) -> None:
    email = f"fallo-correo-{uuid.uuid4()}@example.org"
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = {
        "nombres": "Eva",
        "apellidos": "Sin correo",
        "correo": email,
        "password": "CorrectHorseBattery123!",
        "legal_document_ids": legal_document_ids,
    }
    async with api_client(settings, configure_email_capture(FailingEmailAdapter())) as client:
        response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"

    result = await db_session.execute(
        text("SELECT count(*) FROM public.usuario WHERE lower(correo) = :email"),
        {"email": email.lower()},
    )
    assert result.scalar_one() == 0


async def test_verification_rejects_unknown_token_and_extra_fields(
    migrated_database: str,
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings) as client:
        unknown = await client.post("/api/v1/auth/verify-email", json={"token": "x" * 43})
        extra = await client.post(
            "/api/v1/auth/verify-email",
            json={"token": "x" * 43, "email_verified": True},
        )

    assert unknown.status_code == 400
    assert unknown.json()["error"]["code"] == "EMAIL_TOKEN_INVALID"
    assert extra.status_code == 422
    assert extra.json()["error"]["code"] == "VALIDATION_ERROR"
