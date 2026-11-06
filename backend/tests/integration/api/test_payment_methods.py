"""Tokenized payment-method lifecycle and ownership integration tests."""

from uuid import UUID

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _login


async def _cleanup(session: AsyncSession, user_id: UUID) -> None:
    await session.execute(
        text("DELETE FROM public.metodo_pago WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.commit()
    await cleanup_user(session, user_id)


async def _add_card(
    client: AsyncClient, csrf: str, *, pan: str, cvc: str, month: int = 9
) -> Response:
    return await client.post(
        "/api/v1/me/payment-methods",
        json={
            "pan": pan,
            "cvc": cvc,
            "mes_expiracion": month,
            "anio_expiracion": 2032,
            "tipo": "Tarjeta de crédito",
        },
        headers={"X-CSRF-Token": csrf},
    )


async def test_tokenizes_without_persisting_or_returning_pan_or_cvc(
    migrated_database: str, db_session: AsyncSession, caplog: pytest.LogCaptureFixture
) -> None:
    user_id, email = await create_user(db_session)
    pan, cvc = "4242424242424242", "987"
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            created = await _add_card(client, csrf, pan=pan, cvc=cvc)
            listed = await client.get("/api/v1/me/payment-methods")
            last_method = await client.delete(
                f"/api/v1/me/payment-methods/{created.json()[0]['id']}",
                headers={"X-CSRF-Token": csrf},
            )

        assert created.status_code == 201, created.text
        body = created.json()[0]
        assert body["marca"] == "Visa"
        assert body["ultimos_cuatro"] == "4242"
        assert body["predeterminado"] is True
        assert "token_proveedor" not in body
        assert pan not in created.text
        assert not any("cvc" in key.lower() for key in body)
        assert cvc not in body.values()
        assert listed.status_code == 200
        assert listed.json() == [body]
        assert pan not in listed.text
        assert cvc not in listed.json()[0].values()
        assert last_method.status_code == 409
        assert last_method.json()["error"]["code"] == "LAST_PAYMENT_METHOD"
        stored = (
            await db_session.execute(
                text(
                    "SELECT proveedor,token_proveedor,marca,ultimos_cuatro,mes_expiracion,"
                    "anio_expiracion FROM public.metodo_pago WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
        ).one()
        assert stored[0] == "SAFE_MOCK"
        assert stored[1].startswith("pm_mock_")
        assert pan not in stored[1] and cvc != stored[1]
        assert stored[2] == "Visa" and stored[3].strip() == "4242"
        assert stored[4:] == (9, 2032)
        assert pan not in caplog.text
        assert '"cvc"' not in caplog.text.lower()
    finally:
        await _cleanup(db_session, user_id)


async def test_no_payment_provider_hides_card_tokenization_routes(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        payment_provider="NONE",
    )
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await _add_card(client, csrf, pan="4242424242424242", cvc="123")

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.metodo_pago WHERE usuario_id=:id"),
                {"id": user_id},
            )
            == 0
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_default_method_is_unique_switches_and_deletion_reassigns(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            first = await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            second = await _add_card(client, csrf, pan="5555555555554444", cvc="456")
            second_id = next(item["id"] for item in second.json() if item["marca"] == "Mastercard")
            selected = await client.patch(
                f"/api/v1/me/payment-methods/{second_id}/default",
                headers={"X-CSRF-Token": csrf},
            )
            expiration = await client.patch(
                f"/api/v1/me/payment-methods/{second_id}/expiration",
                json={"mes_expiracion": 10, "anio_expiracion": 2033},
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text("UPDATE public.suscripcion SET metodo_pago_id=:method WHERE usuario_id=:user"),
                {"method": second_id, "user": user_id},
            )
            await db_session.commit()
            removed = await client.delete(
                f"/api/v1/me/payment-methods/{second_id}", headers={"X-CSRF-Token": csrf}
            )
            remaining = await client.get("/api/v1/me/payment-methods")

        assert first.status_code == 201 and first.json()[0]["predeterminado"] is True
        assert second.status_code == 201
        mastercard = next(item for item in second.json() if item["marca"] == "Mastercard")
        assert mastercard["predeterminado"] is False
        assert selected.status_code == 200, selected.text
        assert sum(item["predeterminado"] for item in selected.json()) == 1
        assert expiration.status_code == 200, expiration.text
        assert (
            next(item for item in expiration.json() if item["id"] == second_id)["mes_expiracion"]
            == 10
        )
        assert removed.status_code == 200, removed.text
        assert len(remaining.json()) == 1
        assert remaining.json()[0]["id"] == first.json()[0]["id"]
        assert remaining.json()[0]["predeterminado"] is True
        assert (
            await db_session.scalar(
                text("SELECT token_proveedor FROM public.metodo_pago WHERE metodo_pago_id=:id"),
                {"id": second_id},
            )
            == ""
        )
        assert (
            await db_session.scalar(
                text("SELECT metodo_pago_id FROM public.suscripcion WHERE usuario_id=:id"),
                {"id": user_id},
            )
            is None
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.metodo_pago WHERE usuario_id=:id "
                    "AND estado='ACTIVO' AND es_predeterminado"
                ),
                {"id": user_id},
            )
            == 1
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_payment_methods_require_session_csrf_empresa_and_owned_ids(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    other_id, other_email = await create_user(db_session)
    collaborator_id, collaborator_email = await create_user(db_session, role_code="COLABORADOR")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            unauthorized = await client.get("/api/v1/me/payment-methods")
            csrf = await _login(client, email)
            missing_csrf = await _add_card(client, "", pan="4242424242424242", cvc="123")
            created = await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            extra_sensitive = await client.post(
                "/api/v1/me/payment-methods",
                json={
                    "pan": "4242424242424242",
                    "cvc": "123",
                    "mes_expiracion": 9,
                    "anio_expiracion": 2032,
                    "tipo": "Tarjeta de crédito",
                    "guardar_pan": True,
                },
                headers={"X-CSRF-Token": csrf},
            )
            foreign_id = created.json()[0]["id"]
            await _login(client, collaborator_email)
            wrong_role = await client.get("/api/v1/me/payment-methods")
            await _login(client, other_email)
            foreign = await client.patch(
                f"/api/v1/me/payment-methods/{foreign_id}/default",
                headers={"X-CSRF-Token": client.cookies["safe_csrf"]},
            )
        assert unauthorized.status_code == 401
        assert missing_csrf.status_code == 403
        assert created.status_code == 201
        assert extra_sensitive.status_code == 422
        assert wrong_role.status_code == 403
        assert foreign.status_code == 404
    finally:
        await _cleanup(db_session, user_id)
        await _cleanup(db_session, other_id)
        await _cleanup(db_session, collaborator_id)
