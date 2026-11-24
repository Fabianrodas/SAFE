"""Contrato de lectura pública para documentos legales vigentes."""

import uuid
from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client

INSERT_DOCUMENT = text(
    """
    INSERT INTO public.documento_legal (
        documento_legal_id, tipo, titulo, version, contenido, fecha_publicacion,
        vigente_desde, vigente_hasta, estado
    ) VALUES (
        :id, :type, :title, :version, :content, :published_on,
        :effective_from, :effective_until, :state
    )
    """
)
DELETE_DOCUMENT = text("DELETE FROM public.documento_legal WHERE documento_legal_id = :id")


async def test_public_endpoint_returns_only_the_latest_current_document_per_type(
    migrated_database: str, db_session: AsyncSession
) -> None:
    rows = [
        {
            "id": uuid.uuid4(),
            "type": "TERMINOS_TEST",
            "title": "Términos anteriores",
            "version": "1",
            "content": "old",
            "published_on": date(2025, 1, 1),
            "effective_from": date(2025, 1, 1),
            "effective_until": date(2025, 6, 1),
            "state": "PUBLICADO",
        },
        {
            "id": uuid.uuid4(),
            "type": "TERMINOS_TEST",
            "title": "Términos vigentes",
            "version": "2",
            "content": "current",
            "published_on": date(2025, 6, 2),
            "effective_from": date(2025, 6, 2),
            "effective_until": None,
            "state": "PUBLICADO",
        },
        {
            "id": uuid.uuid4(),
            "type": "TERMINOS_TEST",
            "title": "Borrador",
            "version": "3",
            "content": "draft",
            "published_on": date(2025, 6, 3),
            "effective_from": date(2025, 6, 3),
            "effective_until": None,
            "state": "BORRADOR",
        },
        {
            "id": uuid.uuid4(),
            "type": "TERMINOS_TEST",
            "title": "Publicación futura",
            "version": "4",
            "content": "future",
            "published_on": date(2999, 1, 1),
            "effective_from": date(2025, 6, 3),
            "effective_until": None,
            "state": "PUBLICADO",
        },
    ]
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings) as client:
        try:
            for row in rows:
                await db_session.execute(INSERT_DOCUMENT, row)
            await db_session.commit()
            response = await client.get("/api/v1/legal/documents/current")
        finally:
            for row in rows:
                await db_session.execute(DELETE_DOCUMENT, {"id": row["id"]})
            await db_session.commit()

    assert response.status_code == 200
    documents = response.json()
    assert len([doc for doc in documents if doc["type"] == "TERMINOS_TEST"]) == 1
    document = next(doc for doc in documents if doc["type"] == "TERMINOS_TEST")
    assert document["title"] == "Términos vigentes"
    assert document["version"] == "2"
    assert document["content"] == "current"


async def test_public_endpoint_returns_seeded_current_terms_and_privacy_documents(
    migrated_database: str,
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings) as client:
        response = await client.get("/api/v1/legal/documents/current")

    assert response.status_code == 200
    assert {document["type"] for document in response.json()} == {"TERMINOS", "PRIVACIDAD"}


async def test_public_endpoint_returns_controlled_error_without_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("SAFE_DATABASE_URL", raising=False)
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/api/v1/legal/documents/current")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DATABASE_NOT_CONFIGURED"


async def test_public_endpoint_hides_database_connection_details() -> None:
    unreachable = "postgresql://safe_app:wrong@127.0.0.1:1/does_not_exist"
    settings = Settings(_env_file=None, database_url=unreachable)
    async with api_client(settings) as client:
        response = await client.get("/api/v1/legal/documents/current")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "127.0.0.1" not in response.text
