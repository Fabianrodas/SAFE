"""Comunicaciones: borrador editable, publicación única a Empresa y Colaborador, y archivo."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import cleanup_user
from tests.integration.api.test_collaborator_responses import _prepared_responses

_URL = "/api/v1/admin/communications"


@pytest_asyncio.fixture
async def flow(migrated_database: str, db_session: AsyncSession) -> AsyncIterator[dict[str, Any]]:
    async with _prepared_responses(migrated_database, db_session) as fixture:
        yield fixture


@pytest.mark.asyncio
async def test_admin_publishes_a_communication_once_to_companies_and_professionals(
    migrated_database: str, db_session: AsyncSession, flow: dict[str, Any]
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    communication_id = None
    try:
        async with api_client(settings) as admin:
            headers = {"X-CSRF-Token": await _login_admin(admin, email, secret)}
            draft = {
                "titulo": "Nueva declaración",
                "mensaje": "Borrador",
                "tipo": "CAMBIO_NORMATIVO",
                "audiencia": "TODOS",
            }
            created = await admin.post(_URL, json=draft, headers=headers)
            assert created.status_code == 201, created.text
            communication_id = created.json()["id"]
            assert created.json()["estado"] == "BORRADOR"

            edited = await admin.put(
                f"{_URL}/{communication_id}",
                json={**draft, "mensaje": "El SRI publicó un nuevo formulario."},
                headers=headers,
            )
            assert edited.status_code == 200, edited.text

            published = await admin.post(f"{_URL}/{communication_id}/publish", headers=headers)
            assert published.status_code == 200, published.text
            assert published.json()["estado"] == "PUBLICADA"
            assert published.json()["destinatarios"] >= 2

            # Publicar de nuevo o editar lo publicado no reparte otra vez.
            again = await admin.post(f"{_URL}/{communication_id}/publish", headers=headers)
            assert again.status_code == 409
            late_edit = await admin.put(f"{_URL}/{communication_id}", json=draft, headers=headers)
            assert late_edit.status_code == 409

            company = await flow["company_client"].get("/api/v1/notifications")
            notices = [i for i in company.json()["items"] if i["tipo"] == "COMUNICADO"]
            assert [n["mensaje"] for n in notices] == ["El SRI publicó un nuevo formulario."]
            collaborator = await flow["client"].get("/api/v1/collaborators/me/notifications")
            updates = [i for i in collaborator.json()["items"] if i["tipo"] == "PRODUCT_UPDATES"]
            assert [u["titulo"] for u in updates] == ["Nueva declaración"]

            archived = await admin.post(f"{_URL}/{communication_id}/archive", headers=headers)
            assert archived.status_code == 200, archived.text
            assert archived.json()["estado"] == "ARCHIVADA"
            listed = await admin.get(_URL)
            assert any(row["id"] == communication_id for row in listed.json())
    finally:
        if communication_id is not None:
            await db_session.execute(
                text("DELETE FROM public.comunicado WHERE comunicado_id=:id"),
                {"id": communication_id},
            )
            await db_session.execute(
                text("DELETE FROM public.notificacion_empresa WHERE dedupe_key LIKE :key"),
                {"key": f"communication:{communication_id}:%"},
            )
            await db_session.commit()
        await cleanup_user(db_session, admin_id)
