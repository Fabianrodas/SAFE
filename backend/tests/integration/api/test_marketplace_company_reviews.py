"""Only the owning company may leave one review after finishing a service."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration, _login
from tests.integration.api.test_financial_drafts import _register_company
from tests.integration.api.test_marketplace_payments import (
    _create_reservation,
    _prepared_paid_marketplace,
)


@pytest.mark.asyncio
async def test_completed_company_request_accepts_one_public_review(
    migrated_database: str, db_session: AsyncSession
) -> None:
    class RecordingEmailAdapter:
        def __init__(self) -> None:
            self.sent: list[tuple[str, str, str]] = []

        async def send_notification(self, *, email: str, title: str, message: str) -> None:
            self.sent.append((email, title, message))

    adapter = RecordingEmailAdapter()

    def configure(app) -> None:
        app.state.email_adapter = adapter

    async with _prepared_paid_marketplace(
        migrated_database, db_session, configure=configure
    ) as fixture:
        reservation = await _create_reservation(fixture["client"], fixture)
        assert reservation.status_code == 201, reservation.text
        request_id = UUID(reservation.json()["id"])
        professional_id = fixture["professional_id"]
        interval = (
            (
                await db_session.execute(
                    text(
                        "SELECT fecha_slot_inicio,fecha_slot_fin FROM public.solicitud_contacto "
                        "WHERE solicitud_contacto_id=:id"
                    ),
                    {"id": request_id},
                )
            )
            .mappings()
            .one()
        )
        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET estado='FINALIZADA' "
                "WHERE solicitud_contacto_id=:id"
            ),
            {"id": request_id},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.cita "
                "(cita_id,solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                "modalidad,estado) "
                "VALUES (:id,:request,:professional,:start,:end,'VIRTUAL','COMPLETADA')"
            ),
            {
                "id": uuid4(),
                "request": request_id,
                "professional": professional_id,
                "start": interval["fecha_slot_inicio"],
                "end": interval["fecha_slot_fin"],
            },
        )
        await db_session.commit()
        path = f"/api/v1/marketplace/requests/{request_id}/reviews"
        headers = {"X-CSRF-Token": str(fixture["csrf"])}

        created = await fixture["client"].post(
            path,
            headers=headers,
            json={"calificacion": 5, "comentario": "Atención clara y puntual."},
        )
        duplicate = await fixture["client"].post(
            path,
            headers=headers,
            json={"calificacion": 4, "comentario": "Cambio de opinión."},
        )
        public = await fixture["client"].get(
            f"/api/v1/marketplace/professionals/{professional_id}/reviews"
        )
        detail = await fixture["client"].get(f"/api/v1/marketplace/requests/{request_id}")
        collaborator_email = await db_session.scalar(
            text(
                "SELECT usuario.correo FROM public.usuario usuario "
                "JOIN public.colaborador collaborator USING(usuario_id) "
                "WHERE collaborator.colaborador_id=:id"
            ),
            {"id": fixture["profiles"][0][2]},
        )
        assert collaborator_email is not None
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as collaborator_client:
            await _login(collaborator_client, collaborator_email)
            collaborator_inbox = await collaborator_client.get(
                "/api/v1/collaborators/me/notifications"
            )

        assert created.status_code == 201, created.text
        assert created.json()["estado"] == "PUBLICADA"
        assert created.json()["calificacion"] == 5
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "MARKETPLACE_REVIEW_ALREADY_EXISTS"
        assert public.status_code == 200, public.text
        assert public.json()["total"] == 1
        assert public.json()["items"][0]["comentario"] == "Atención clara y puntual."
        assert detail.status_code == 200, detail.text
        assert detail.json()["resena"]["id"] == created.json()["id"]
        assert collaborator_inbox.status_code == 200, collaborator_inbox.text
        assert [item["tipo"] for item in collaborator_inbox.json()["items"]] == ["NEW_REVIEW"]
        assert adapter.sent == []


@pytest.mark.asyncio
async def test_review_requires_finalized_request_and_rating_from_one_to_five(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        reservation = await _create_reservation(fixture["client"], fixture)
        path = f"/api/v1/marketplace/requests/{reservation.json()['id']}/reviews"
        headers = {"X-CSRF-Token": str(fixture["csrf"])}

        unfinished = await fixture["client"].post(
            path, headers=headers, json={"calificacion": 5, "comentario": "Aún no termina."}
        )
        invalid_rating = await fixture["client"].post(
            path, headers=headers, json={"calificacion": 0, "comentario": "Fuera de rango."}
        )

        assert unfinished.status_code == 409
        assert unfinished.json()["error"]["code"] == "MARKETPLACE_REVIEW_REQUIRES_FINALIZED_REQUEST"
        assert invalid_rating.status_code == 422
        invalid_payload = await fixture["client"].post(
            path,
            headers=headers,
            json={"calificacion": 5, "empresa_id": str(fixture["company_id"])},
        )
        assert invalid_payload.status_code == 422


@pytest.mark.asyncio
async def test_review_hides_foreign_request_and_requires_authenticated_company(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        reservation = await _create_reservation(fixture["client"], fixture)
        path = f"/api/v1/marketplace/requests/{reservation.json()['id']}/reviews"
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as anonymous_client:
            anonymous = await anonymous_client.post(
                path, json={"calificacion": 5, "comentario": "Anónimo."}
            )

        foreign_user_id, foreign_email = await create_company_user(db_session)
        foreign_company_id: str | None = None
        try:
            async with api_client(settings) as foreign_client:
                foreign_company_id, _ = await _register_company(
                    db_session, foreign_client, foreign_email
                )
                csrf = await _login(foreign_client, foreign_email)
                foreign = await foreign_client.post(
                    path,
                    headers={"X-CSRF-Token": csrf},
                    json={"calificacion": 5, "comentario": "Otra empresa."},
                )

            assert anonymous.status_code == 401
            assert foreign.status_code == 404
            assert foreign.json()["error"]["code"] == "MARKETPLACE_REQUEST_NOT_FOUND"
        finally:
            await _cleanup_registration(db_session, foreign_user_id, foreign_company_id)
