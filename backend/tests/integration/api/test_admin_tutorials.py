"""Admin tutorial CRUD validates publication, media URLs, and audited writes."""

from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_CATALOG = "/api/v1/admin/tutorials"


def _tutorial_payload(**overrides: object) -> dict[str, object]:
    return {
        "modulo": "TUTORIALES",
        "titulo": "Tutorial temporal del roadmap",
        "descripcion": "Contenido de integración.",
        "categoria": "Inicio",
        "audiencia": "TODOS",
        "url_video": "https://media.example.test/tutorial.mp4",
        "url_miniatura": "https://media.example.test/tutorial.webp",
        "duracion_segundos": 90,
        "estado": "BORRADOR",
        "orden_visualizacion": 1,
    } | overrides


async def _cleanup_tutorial(session: AsyncSession, tutorial_id: UUID) -> None:
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
        {"id": tutorial_id},
    )
    await session.execute(
        text("DELETE FROM public.video_tutorial WHERE video_tutorial_id=:id"),
        {"id": tutorial_id},
    )
    await session.commit()


@pytest.mark.asyncio
async def test_admin_tutorial_catalog_requires_admin_access(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get(_CATALOG)
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await client.get(_CATALOG)
            denied_write = await client.post(
                _CATALOG,
                json=_tutorial_payload(),
                headers={"X-CSRF-Token": csrf},
            )
        assert anonymous.status_code == 401
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
        assert denied_write.status_code == 403
        assert denied_write.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_can_create_publish_update_delete_and_audit_tutorial(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    tutorial_id: UUID | None = None
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            headers = {"X-CSRF-Token": csrf}
            catalog = await admin.get(_CATALOG)
            assert catalog.status_code == 200, catalog.text
            assert {item["codigo"] for item in catalog.json()["modules"]} >= {"TUTORIALES"}

            missing_csrf = await admin.post(_CATALOG, json=_tutorial_payload())
            assert missing_csrf.status_code == 403
            assert missing_csrf.json()["error"]["code"] == "CSRF_TOKEN_MISSING"

            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            missing_step_up = await admin.post(_CATALOG, json=_tutorial_payload(), headers=headers)
            assert missing_step_up.status_code == 403
            assert missing_step_up.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()

            created = await admin.post(_CATALOG, json=_tutorial_payload(), headers=headers)
            assert created.status_code == 201, created.text
            tutorial_id = UUID(created.json()["id"])
            assert created.json()["estado"] == "BORRADOR"
            assert created.json()["published_at"] is None
            assert created.json()["modulo"] == "TUTORIALES"

            published = await admin.put(
                f"{_CATALOG}/{tutorial_id}",
                json=_tutorial_payload(estado="PUBLICADO"),
                headers=headers,
            )
            assert published.status_code == 200, published.text
            assert published.json()["published_at"]
            assert published.json()["created_by"] == str(admin_id)
            assert published.json()["updated_by"] == str(admin_id)

            catalog = await admin.get(_CATALOG)
            saved = next(
                item for item in catalog.json()["tutorials"] if item["id"] == str(tutorial_id)
            )
            assert saved["estado"] == "PUBLICADO"
            assert saved["published_at"] == published.json()["published_at"]

            hidden = await admin.put(
                f"{_CATALOG}/{tutorial_id}",
                json=_tutorial_payload(estado="OCULTO"),
                headers=headers,
            )
            assert hidden.status_code == 200, hidden.text
            assert hidden.json()["published_at"] == published.json()["published_at"]

            deleted = await admin.delete(f"{_CATALOG}/{tutorial_id}", headers=headers)
            assert deleted.status_code == 204, deleted.text
            catalog = await admin.get(_CATALOG)
            assert all(item["id"] != str(tutorial_id) for item in catalog.json()["tutorials"])

        audit = (
            await db_session.execute(
                text(
                    "SELECT accion, valores_anteriores, valores_nuevos "
                    "FROM public.auditoria_cambio WHERE registro_id=:id"
                ),
                {"id": tutorial_id},
            )
        ).all()
        assert sorted(row.accion for row in audit) == ["DELETE", "INSERT", "UPDATE", "UPDATE"]
        inserted = next(row for row in audit if row.accion == "INSERT")
        deleted_audit = next(row for row in audit if row.accion == "DELETE")
        assert inserted.valores_nuevos["url_video"] == "https://media.example.test/tutorial.mp4"
        assert deleted_audit.valores_anteriores["estado"] == "OCULTO"
    finally:
        if tutorial_id is not None:
            await _cleanup_tutorial(db_session, tutorial_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_tutorial_writes_reject_unknown_modules_extra_fields_and_unsafe_urls(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            headers = {"X-CSRF-Token": csrf}
            unknown_module = await admin.post(
                _CATALOG, json=_tutorial_payload(modulo="NO_EXISTE"), headers=headers
            )
            extra_field = await admin.post(
                _CATALOG,
                json=_tutorial_payload(published_at="2026-01-01T00:00:00Z"),
                headers=headers,
            )
            loopback_video = await admin.post(
                _CATALOG,
                json=_tutorial_payload(url_video="https://127.0.0.1/private.mp4"),
                headers=headers,
            )
            idna_loopback_video = await admin.post(
                _CATALOG,
                json=_tutorial_payload(url_video="https://１２７.０.０.１/private.mp4"),
                headers=headers,
            )
            blob_video = await admin.post(
                _CATALOG,
                json=_tutorial_payload(url_video="blob:https://media.example.test/video"),
                headers=headers,
            )
            insecure_thumbnail = await admin.post(
                _CATALOG,
                json=_tutorial_payload(url_miniatura="http://media.example.test/thumb.jpg"),
                headers=headers,
            )
            unsupported_audience = await admin.post(
                _CATALOG,
                json=_tutorial_payload(audiencia="ADMINISTRADOR"),
                headers=headers,
            )
            negative_duration = await admin.post(
                _CATALOG,
                json=_tutorial_payload(duracion_segundos=-1),
                headers=headers,
            )
        assert unknown_module.status_code == 422
        assert extra_field.status_code == 422
        assert loopback_video.status_code == 422
        assert idna_loopback_video.status_code == 422
        assert blob_video.status_code == 422
        assert insecure_thumbnail.status_code == 422
        assert unsupported_audience.status_code == 422
        assert negative_duration.status_code == 422
    finally:
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_tutorial_audit_redacts_url_query_and_fragment_credentials(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    tutorial_id: UUID | None = None
    video_url = "https://media.example.test/tutorial.mp4?token=video-secret&expires=300"
    thumbnail_url = (
        "https://media.example.test/tutorial.webp?signature=image-secret#fragment-secret"
    )
    updated_video_url = "https://cdn.example.test/updated.mp4?access_token=updated-video-secret#video-fragment-secret"
    updated_thumbnail_url = (
        "https://cdn.example.test/updated.webp?signature=updated-image-secret#image-fragment-secret"
    )
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            created = await admin.post(
                _CATALOG,
                json=_tutorial_payload(url_video=video_url, url_miniatura=thumbnail_url),
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201, created.text
            tutorial_id = UUID(created.json()["id"])
            assert created.json()["url_video"] == video_url
            assert created.json()["url_miniatura"] == thumbnail_url

            persisted_insert = (
                await db_session.execute(
                    text(
                        "SELECT valores_nuevos FROM public.auditoria_cambio "
                        "WHERE registro_id=:id AND accion='INSERT'"
                    ),
                    {"id": tutorial_id},
                )
            ).scalar_one()
            assert persisted_insert["url_video"] == "https://media.example.test/tutorial.mp4?***"
            assert (
                persisted_insert["url_miniatura"]
                == "https://media.example.test/tutorial.webp?***#***"
            )

            updated = await admin.put(
                f"{_CATALOG}/{tutorial_id}",
                json=_tutorial_payload(
                    url_video=updated_video_url,
                    url_miniatura=updated_thumbnail_url,
                ),
                headers={"X-CSRF-Token": csrf},
            )
            assert updated.status_code == 200, updated.text
            assert updated.json()["url_video"] == updated_video_url
            assert updated.json()["url_miniatura"] == updated_thumbnail_url

            deleted = await admin.delete(
                f"{_CATALOG}/{tutorial_id}", headers={"X-CSRF-Token": csrf}
            )
            assert deleted.status_code == 204, deleted.text

            catalog = await admin.get(_CATALOG)
            assert catalog.status_code == 200
            audits = [
                item for item in catalog.json()["audits"] if item["registro_id"] == str(tutorial_id)
            ]
            insert_audit = next(item for item in audits if item["accion"] == "INSERT")
            update_audit = next(item for item in audits if item["accion"] == "UPDATE")
            delete_audit = next(item for item in audits if item["accion"] == "DELETE")
            assert (
                insert_audit["valores_nuevos"]["url_video"]
                == "https://media.example.test/tutorial.mp4?***"
            )
            assert (
                insert_audit["valores_nuevos"]["url_miniatura"]
                == "https://media.example.test/tutorial.webp?***#***"
            )
            assert (
                update_audit["valores_anteriores"]["url_video"]
                == "https://media.example.test/tutorial.mp4?***"
            )
            assert (
                update_audit["valores_nuevos"]["url_video"]
                == "https://cdn.example.test/updated.mp4?***#***"
            )
            assert (
                update_audit["valores_nuevos"]["url_miniatura"]
                == "https://cdn.example.test/updated.webp?***#***"
            )
            assert (
                delete_audit["valores_anteriores"]["url_video"]
                == "https://cdn.example.test/updated.mp4?***#***"
            )
            assert "secret" not in str(audits)
            assert "fragment" not in str(audits)

        persisted_audits = (
            await db_session.execute(
                text(
                    "SELECT valores_anteriores, valores_nuevos FROM public.auditoria_cambio "
                    "WHERE registro_id=:id"
                ),
                {"id": tutorial_id},
            )
        ).all()
        assert len(persisted_audits) == 3
        assert all(
            "secret" not in str(row) and "fragment" not in str(row) for row in persisted_audits
        )
    finally:
        if tutorial_id is not None:
            await _cleanup_tutorial(db_session, tutorial_id)
        await cleanup_user(db_session, admin_id)
