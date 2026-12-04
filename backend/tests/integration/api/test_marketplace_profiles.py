"""Public profile projection and review privacy for the company Marketplace."""

from datetime import UTC, datetime, time, timedelta
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_financial_drafts import _register_company
from tests.integration.api.test_marketplace_search import (
    _add_published_review,
    _cleanup_marketplace,
    _create_professional,
)


async def _add_hidden_review(
    session: AsyncSession,
    *,
    company_id: str,
    collaborator_id: UUID,
) -> None:
    request_id = await session.scalar(
        text(
            "INSERT INTO public.solicitud_contacto "
            "(empresa_id,colaborador_id,descripcion,estado) "
            "VALUES (:company,:profile,'Hidden review fixture','FINALIZADA') "
            "RETURNING solicitud_contacto_id"
        ),
        {"company": UUID(company_id), "profile": collaborator_id},
    )
    await session.execute(
        text(
            "INSERT INTO public.resena_colaborador "
            "(solicitud_contacto_id,calificacion,comentario,estado) "
            "VALUES (:request,1,'Private moderation comment','OCULTA')"
        ),
        {"request": request_id},
    )
    await session.commit()


async def test_public_profile_returns_active_data_without_private_credentials(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    requester_id, email = await create_company_user(db_session)
    company_id: str | None = None
    profiles: list[tuple[UUID, UUID, UUID, UUID]] = []
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            company_id, _ = await _register_company(db_session, client, email)
            profile = await _create_professional(
                db_session,
                names=("Lucía", "Mora"),
                specialty_code="TRIBUTARIO",
                rate=45,
                profession="Contadora",
                experience=None,
                active_service=True,
            )
            profiles.append(profile)
            await db_session.execute(
                text(
                    "UPDATE public.colaborador SET cv_visible=true,numero_licencia='LIC-PRIVATE',"
                    "entidad_emisora='Colegio privado',archivo_credencial_url="
                    "'https://files.example/private-credential.pdf',"
                    "foto_perfil_url='https://files.example/profile.jpg' "
                    "WHERE colaborador_id=:id"
                ),
                {"id": profile[2]},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.horario_disponibilidad "
                    "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
                    "VALUES (:id,1,'09:00','13:00','VIRTUAL',true)"
                ),
                {"id": profile[2]},
            )
            await db_session.commit()
            await _add_published_review(
                db_session,
                company_id=company_id,
                collaborator_id=profile[2],
                rating=5,
            )
            await _add_published_review(
                db_session,
                company_id=company_id,
                collaborator_id=profile[2],
                rating=3,
            )
            await _add_hidden_review(
                db_session,
                company_id=company_id,
                collaborator_id=profile[2],
            )

            response = await client.get(f"/api/v1/marketplace/professionals/{profile[2]}")
            reviews = await client.get(f"/api/v1/marketplace/professionals/{profile[2]}/reviews")
            filtered = await client.get(
                f"/api/v1/marketplace/professionals/{profile[2]}/reviews",
                params={"calificacion": 5},
            )
            best_rated = await client.get(
                f"/api/v1/marketplace/professionals/{profile[2]}/reviews",
                params={"orden": "MEJOR_VALORADAS", "page_size": 1},
            )

        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["profesional"]["nombres"] == "Lucía"
        assert payload["profesional"]["anios_experiencia"] == 8
        assert payload["profesional"]["cv_visible"] is True
        assert payload["profesional"]["cv_url"] == "https://files.example/cv.pdf"
        assert payload["profesional"]["foto_perfil_url"] == "https://files.example/profile.jpg"
        assert len(payload["especialidades"]) == 1
        assert payload["servicios"][0]["nombre"] == "Asesoría inicial"
        assert payload["horarios"][0]["hora_inicio"] == "09:00:00"
        serialized = response.text
        assert "LIC-PRIVATE" not in serialized
        assert "Colegio privado" not in serialized
        assert "private-credential.pdf" not in serialized
        assert {
            "numero_licencia",
            "entidad_emisora",
            "archivo_credencial_url",
            "credencial_presente",
        }.isdisjoint(payload["profesional"])
        assert "correo" not in payload["profesional"]
        assert "telefono" not in payload["profesional"]
        assert reviews.status_code == 200, reviews.text
        assert reviews.json()["total"] == 2
        assert {item["calificacion"] for item in reviews.json()["items"]} == {3, 5}
        assert "Private moderation comment" not in reviews.text
        assert filtered.json()["total"] == 1
        assert filtered.json()["items"][0]["calificacion"] == 5
        assert best_rated.json()["page_size"] == 1
        assert best_rated.json()["items"][0]["calificacion"] == 5

        storage_locator = "applications/private-only-object-key"
        photo_locator = "applications/private-photo-object-key"
        await db_session.execute(
            text(
                "UPDATE public.colaborador SET cv_url=:locator,foto_perfil_url=:photo_locator "
                "WHERE colaborador_id=:id"
            ),
            {"id": profile[2], "locator": storage_locator, "photo_locator": photo_locator},
        )
        await db_session.commit()
        async with api_client(settings) as client:
            await _login(client, email)
            private_storage = await client.get(f"/api/v1/marketplace/professionals/{profile[2]}")
        assert private_storage.status_code == 200, private_storage.text
        assert private_storage.json()["profesional"]["cv_visible"] is True
        assert private_storage.json()["profesional"]["cv_url"] is None
        assert private_storage.json()["profesional"]["foto_perfil_url"] is None
        assert storage_locator not in private_storage.text
        assert photo_locator not in private_storage.text

        await db_session.execute(
            text(
                "UPDATE public.colaborador SET "
                "cv_url='private-asset://applications/private/cv',"
                "foto_perfil_url='private-asset://applications/private/photo' "
                "WHERE colaborador_id=:id"
            ),
            {"id": profile[2]},
        )
        await db_session.commit()
        async with api_client(settings) as client:
            await _login(client, email)
            private_cv = await client.get(f"/api/v1/marketplace/professionals/{profile[2]}")

        assert private_cv.status_code == 200, private_cv.text
        assert private_cv.json()["profesional"]["cv_visible"] is True
        assert private_cv.json()["profesional"]["cv_url"] is None
        assert private_cv.json()["profesional"]["foto_perfil_url"] is None
    finally:
        await _cleanup_marketplace(db_session, requester_id, company_id, profiles)


async def test_nonpublic_profile_is_hidden_and_cv_requires_explicit_visibility(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    requester_id, email = await create_company_user(db_session)
    company_id: str | None = None
    profiles: list[tuple[UUID, UUID, UUID, UUID]] = []
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            company_id, _ = await _register_company(db_session, client, email)
            hidden = await _create_professional(
                db_session,
                names=("Perfil", "Oculto"),
                specialty_code="TRIBUTARIO",
                rate=30,
                profession="Contadora",
                visible=False,
            )
            private_cv = await _create_professional(
                db_session,
                names=("CV", "Privado"),
                specialty_code="TRIBUTARIO",
                rate=30,
                profession="Contadora",
            )
            suspended = await _create_professional(
                db_session,
                names=("Perfil", "Suspendido"),
                specialty_code="TRIBUTARIO",
                rate=30,
                profession="Contadora",
                state="SUSPENDIDO",
            )
            profiles.extend([hidden, private_cv, suspended])
            response_hidden = await client.get(f"/api/v1/marketplace/professionals/{hidden[2]}")
            response_suspended = await client.get(
                f"/api/v1/marketplace/professionals/{suspended[2]}"
            )
            response_private_cv = await client.get(
                f"/api/v1/marketplace/professionals/{private_cv[2]}"
            )

        assert response_hidden.status_code == 404
        assert response_suspended.status_code == 404
        assert response_private_cv.status_code == 200, response_private_cv.text
        assert response_private_cv.json()["profesional"]["cv_visible"] is False
        assert response_private_cv.json()["profesional"]["cv_url"] is None
    finally:
        await _cleanup_marketplace(db_session, requester_id, company_id, profiles)


async def test_empty_review_catalog_returns_zero_results_without_negative_offset(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    requester_id, email = await create_company_user(db_session)
    company_id: str | None = None
    profiles: list[tuple[UUID, UUID, UUID, UUID]] = []
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            company_id, _ = await _register_company(db_session, client, email)
            profile = await _create_professional(
                db_session,
                names=("Reseñas", "Vacías"),
                specialty_code="TRIBUTARIO",
                rate=45,
                profession="Contadora",
                active_service=True,
            )
            profiles.append(profile)

            empty = await client.get(f"/api/v1/marketplace/professionals/{profile[2]}/reviews")
            unmatched = await client.get(
                f"/api/v1/marketplace/professionals/{profile[2]}/reviews",
                params={"calificacion": 4, "page": 99},
            )

        for response in (empty, unmatched):
            assert response.status_code == 200, response.text
            assert response.json()["items"] == []
            assert response.json()["total"] == 0
            assert response.json()["page"] == 0
            assert response.json()["total_pages"] == 0
    finally:
        await _cleanup_marketplace(db_session, requester_id, company_id, profiles)


async def test_availability_uses_service_duration_timezone_and_non_cancelled_appointments(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    requester_id, email = await create_company_user(db_session)
    company_id: str | None = None
    profiles: list[tuple[UUID, UUID, UUID, UUID]] = []
    settings = Settings(_env_file=None, database_url=migrated_database)
    profile_id: UUID | None = None
    service_id: UUID | None = None
    async with api_client(settings) as client:
        try:
            await _login(client, email)
            company_id, _ = await _register_company(db_session, client, email)
            profile = await _create_professional(
                db_session,
                names=("Agenda", "Profesional"),
                specialty_code="TRIBUTARIO",
                rate=45,
                profession="Contadora",
                active_service=True,
            )
            profiles.append(profile)
            profile_id = profile[2]
            await db_session.execute(
                text(
                    "UPDATE public.colaborador SET zona_horaria='America/Guayaquil' "
                    "WHERE colaborador_id=:id"
                ),
                {"id": profile_id},
            )
            service_id = await db_session.scalar(
                text(
                    "SELECT servicio_id FROM public.servicio_profesional "
                    "WHERE colaborador_id=:id AND activo LIMIT 1"
                ),
                {"id": profile_id},
            )
            assert service_id is not None
            await db_session.execute(
                text(
                    "INSERT INTO public.horario_disponibilidad "
                    "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
                    "VALUES (:id,1,'09:00','13:00','VIRTUAL',true)"
                ),
                {"id": profile_id},
            )
            for hour, state in ((10, "PROGRAMADA"), (11, "CANCELADA")):
                request_id = await db_session.scalar(
                    text(
                        "INSERT INTO public.solicitud_contacto "
                        "(empresa_id,colaborador_id,servicio_id,fecha_preferida,hora_preferida,"
                        "descripcion,estado) VALUES (:company,:profile,:service,'2027-01-04',"
                        ":hour,'Availability fixture','FINALIZADA') "
                        "RETURNING solicitud_contacto_id"
                    ),
                    {
                        "company": UUID(company_id),
                        "profile": profile_id,
                        "service": service_id,
                        "hour": time(hour, 0),
                    },
                )
                await db_session.execute(
                    text(
                        "INSERT INTO public.cita "
                        "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                        "modalidad,estado) "
                        "VALUES (:request,:profile,:start,:end,'VIRTUAL',:state)"
                    ),
                    {
                        "request": request_id,
                        "profile": profile_id,
                        "start": datetime(2027, 1, 4, hour + 5, tzinfo=UTC),
                        "end": datetime(2027, 1, 4, hour + 6, tzinfo=UTC),
                        "state": state,
                    },
                )
            await db_session.commit()

            response = await client.get(
                f"/api/v1/marketplace/professionals/{profile_id}/availability",
                params={"service_id": str(service_id), "fecha_desde": "2027-01-04", "dias": 1},
            )
            wrong_service = await client.get(
                f"/api/v1/marketplace/professionals/{profile_id}/availability",
                params={"service_id": str(uuid4()), "fecha_desde": "2027-01-04", "dias": 1},
            )
            stale_date = (datetime.now(UTC).date() - timedelta(days=1)).isoformat()
            past = await client.get(
                f"/api/v1/marketplace/professionals/{profile_id}/availability",
                params={"service_id": str(service_id), "fecha_desde": stale_date, "dias": 1},
            )
        finally:
            await _cleanup_marketplace(db_session, requester_id, company_id, profiles)

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["zona_horaria"] == "America/Guayaquil"
    assert payload["fecha_desde"] == "2027-01-04"
    assert payload["dias"][0]["fecha"] == "2027-01-04"
    assert [
        (slot["hora_inicio"], slot["hora_fin"], slot["ocupado"])
        for slot in payload["dias"][0]["slots"]
    ] == [
        ("09:00:00", "10:00:00", False),
        ("10:00:00", "11:00:00", True),
        ("11:00:00", "12:00:00", False),
        ("12:00:00", "13:00:00", False),
    ]
    assert wrong_service.status_code == 404
    assert past.status_code == 422
    assert past.json()["error"]["code"] == "MARKETPLACE_AVAILABILITY_DATE_PAST"
