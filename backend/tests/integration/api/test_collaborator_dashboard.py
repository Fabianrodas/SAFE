"""Collaborator dashboard metrics stay private, calendar-aware and bounded."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.collaborators import dashboard as dashboard_module
from tests.conftest import api_client
from tests.integration.api.test_collaborator_profile import (
    _cleanup,
    _create_identity,
)
from tests.integration.api.test_collaborator_profile import (
    _login as _login_profile,
)
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_marketplace_reservations import _prepared_marketplace
from tests.integration.api.test_marketplace_search import _create_professional

DASHBOARD_PATH = "/api/v1/collaborators/me/dashboard"
LOCAL_ZONE = ZoneInfo("America/Guayaquil")


@pytest.mark.asyncio
async def test_dashboard_response_window_has_matching_partial_index(
    db_session: AsyncSession,
) -> None:
    index_definition = await db_session.scalar(
        text(
            "SELECT indexdef FROM pg_indexes "
            "WHERE schemaname='public' "
            "AND indexname='idx_solicitud_colaborador_fecha_respuesta'"
        )
    )

    assert index_definition is not None
    normalized = index_definition.lower().replace('"', "")
    assert "using btree (colaborador_id, fecha_respuesta)" in normalized
    assert "where (fecha_respuesta is not null)" in normalized
    assert (
        await db_session.scalar(
            text(
                "SELECT index_state.indisvalid FROM pg_index AS index_state "
                "JOIN pg_class AS index_class ON index_class.oid=index_state.indexrelid "
                "JOIN pg_namespace AS index_schema "
                "ON index_schema.oid=index_class.relnamespace "
                "JOIN pg_class AS table_class ON table_class.oid=index_state.indrelid "
                "WHERE index_schema.nspname='public' "
                "AND index_class.relname='idx_solicitud_colaborador_fecha_respuesta' "
                "AND table_class.relname='solicitud_contacto'"
            )
        )
    ) is True


@asynccontextmanager
async def _prepared_dashboard(
    migrated_database: str,
    db_session: AsyncSession,
    *,
    configure=None,
) -> AsyncIterator[dict[str, object]]:
    async with _prepared_marketplace(migrated_database, db_session) as base:
        own_user_id = base["profiles"][0][0]
        own_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": own_user_id},
        )
        assert own_email is not None
        async with api_client(
            Settings(_env_file=None, database_url=migrated_database), configure=configure
        ) as client:
            csrf = await _login(client, own_email)
            yield {
                **base,
                "company_client": base["client"],
                "client": client,
                "csrf": csrf,
                "own_user_id": own_user_id,
            }


async def _request(
    session: AsyncSession,
    *,
    company_id: str,
    collaborator_id: UUID,
    state: str,
    created_at: datetime,
    fecha_respuesta: datetime | None = None,
    service_id: UUID | None = None,
) -> UUID:
    request_id = await session.scalar(
        text(
            "INSERT INTO public.solicitud_contacto "
            "(empresa_id,colaborador_id,servicio_id,fecha_preferida,hora_preferida,"
            "descripcion,estado,created_at,fecha_respuesta) "
            "VALUES (:company,:collaborator,:service,:preferred_date,'09:00',"
            "'Dashboard integration fixture',:state,:created_at,:responded_at) "
            "RETURNING solicitud_contacto_id"
        ),
        {
            "company": UUID(company_id),
            "collaborator": collaborator_id,
            "service": service_id,
            "preferred_date": created_at.astimezone(LOCAL_ZONE).date(),
            "state": state,
            "created_at": created_at,
            "responded_at": fecha_respuesta,
        },
    )
    assert request_id is not None
    return request_id


async def _appointment(
    session: AsyncSession,
    *,
    request_id: UUID,
    collaborator_id: UUID,
    starts_at: datetime,
    ends_at: datetime,
    state: str,
) -> None:
    await session.execute(
        text(
            "INSERT INTO public.cita "
            "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,modalidad,estado) "
            "VALUES (:request,:collaborator,:starts,:ends,'VIRTUAL',:state)"
        ),
        {
            "request": request_id,
            "collaborator": collaborator_id,
            "starts": starts_at,
            "ends": ends_at,
            "state": state,
        },
    )


async def _review(session: AsyncSession, *, request_id: UUID, rating: int, state: str) -> None:
    await session.execute(
        text(
            "INSERT INTO public.resena_colaborador "
            "(solicitud_contacto_id,calificacion,estado) VALUES (:request,:rating,:state)"
        ),
        {"request": request_id, "rating": rating, "state": state},
    )


@pytest.mark.asyncio
async def test_dashboard_requires_collaborator_session_and_has_bounded_empty_response(
    migrated_database: str, db_session: AsyncSession
) -> None:
    statements: list[str] = []

    def record_queries(app) -> None:
        event.listen(
            app.state.db_engine.sync_engine,
            "before_cursor_execute",
            lambda _conn, _cursor, statement, _params, _context, _many: (
                statements.append(statement)
                if statement.lstrip().lower().startswith(("select", "with"))
                else None
            ),
        )

    async with _prepared_dashboard(
        migrated_database, db_session, configure=record_queries
    ) as fixture:
        async with api_client(
            Settings(_env_file=None, database_url=migrated_database)
        ) as anonymous:
            unauthenticated = await anonymous.get(DASHBOARD_PATH)

        client = fixture["client"]
        wrong_role = await fixture["company_client"].get(DASHBOARD_PATH)
        statements.clear()
        empty = await client.get(DASHBOARD_PATH)
        select_count = len(statements)

    assert unauthenticated.status_code == 401
    assert wrong_role.status_code == 403
    assert wrong_role.json()["error"]["code"] == "COLLABORATOR_REQUIRED"
    assert empty.status_code == 200, empty.text
    payload = empty.json()
    assert payload["solicitudes_pendientes"] == 0
    assert payload["citas_este_mes"] == 0
    assert payload["servicios_completados"] == 0
    assert payload["calificacion_promedio"] is None
    assert payload["cantidad_resenas"] == 0
    assert payload["solicitud_reciente"] is None
    assert [item["clave"] for item in payload["metricas"]] == [
        "SERVICIOS",
        "HORAS",
        "TIEMPO_RESPUESTA",
        "TASA_ACEPTACION",
    ]
    assert all(item["total_actual"] == 0 for item in payload["metricas"])
    assert all(item["serie"] == [] for item in payload["metricas"])
    assert select_count <= 5


@pytest.mark.asyncio
async def test_dashboard_rejects_collaborator_without_an_active_profile(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email, _application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=False
    )
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )

    try:
        async with api_client(settings) as client:
            await _login_profile(client, email)
            response = await client.get(DASHBOARD_PATH)
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "COLLABORATOR_PROFILE_UNAVAILABLE"
    finally:
        await _cleanup(db_session, user_ids=[user_id], application_ids=[])


@pytest.mark.asyncio
async def test_dashboard_preserves_local_month_boundaries_and_existing_metric_semantics(
    migrated_database: str,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fixed_now = datetime(2026, 10, 15, 12, tzinfo=LOCAL_ZONE)
    monkeypatch.setattr(dashboard_module, "_dashboard_now", lambda _timezone: fixed_now)

    async with _prepared_dashboard(migrated_database, db_session) as fixture:
        collaborator_id = fixture["professional_id"]
        company_id = str(fixture["company_id"])
        service_id = fixture["service_id"]
        foreign_profile = await _create_professional(
            db_session,
            names=("Dashboard", "Ajena"),
            specialty_code="TRIBUTARIO",
            rate=90,
            profession="Contadora",
        )
        fixture["profiles"].append(foreign_profile)
        foreign_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=foreign_profile[2],
            state="ENVIADA",
            created_at=datetime(2026, 10, 15, 11, tzinfo=LOCAL_ZONE),
        )
        await _appointment(
            db_session,
            request_id=foreign_request,
            collaborator_id=foreign_profile[2],
            starts_at=datetime(2026, 10, 15, 16, tzinfo=LOCAL_ZONE),
            ends_at=datetime(2026, 10, 15, 17, tzinfo=LOCAL_ZONE),
            state="COMPLETADA",
        )
        await _review(db_session, request_id=foreign_request, rating=1, state="PUBLICADA")

        previous_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            state="FINALIZADA",
            created_at=datetime(2025, 10, 14, 3, 30, tzinfo=LOCAL_ZONE),
            fecha_respuesta=datetime(2025, 10, 14, 23, 30, tzinfo=LOCAL_ZONE),
            service_id=service_id,
        )
        current_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            state="FINALIZADA",
            created_at=datetime(2026, 9, 30, 23, 30, tzinfo=LOCAL_ZONE),
            fecha_respuesta=datetime(2026, 10, 1, 0, 30, tzinfo=LOCAL_ZONE),
            service_id=service_id,
        )
        rejected_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            state="RECHAZADA",
            created_at=datetime(2026, 10, 1, 0, 0, tzinfo=LOCAL_ZONE),
            fecha_respuesta=datetime(2026, 10, 1, 3, 0, tzinfo=LOCAL_ZONE),
            service_id=service_id,
        )
        pending_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            state="ENVIADA",
            created_at=datetime(2026, 10, 15, 10, tzinfo=LOCAL_ZONE),
            service_id=service_id,
        )
        next_month_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            state="FINALIZADA",
            created_at=datetime(2026, 11, 1, 0, 30, tzinfo=LOCAL_ZONE),
            fecha_respuesta=datetime(2026, 11, 1, 1, 30, tzinfo=LOCAL_ZONE),
            service_id=service_id,
        )

        await _appointment(
            db_session,
            request_id=previous_request,
            collaborator_id=collaborator_id,
            starts_at=datetime(2025, 10, 15, 22, tzinfo=LOCAL_ZONE),
            ends_at=datetime(2025, 10, 15, 23, tzinfo=LOCAL_ZONE),
            state="COMPLETADA",
        )
        await _appointment(
            db_session,
            request_id=current_request,
            collaborator_id=collaborator_id,
            starts_at=datetime(2026, 10, 1, 0, 30, tzinfo=LOCAL_ZONE),
            ends_at=datetime(2026, 10, 1, 2, tzinfo=LOCAL_ZONE),
            state="COMPLETADA",
        )
        await _appointment(
            db_session,
            request_id=pending_request,
            collaborator_id=collaborator_id,
            starts_at=datetime(2026, 10, 15, 15, tzinfo=LOCAL_ZONE),
            ends_at=datetime(2026, 10, 15, 16, tzinfo=LOCAL_ZONE),
            state="PROGRAMADA",
        )
        await _appointment(
            db_session,
            request_id=next_month_request,
            collaborator_id=collaborator_id,
            starts_at=datetime(2026, 11, 1, 0, 30, tzinfo=LOCAL_ZONE),
            ends_at=datetime(2026, 11, 1, 1, 30, tzinfo=LOCAL_ZONE),
            state="COMPLETADA",
        )
        await _review(db_session, request_id=previous_request, rating=4, state="PUBLICADA")
        await _review(db_session, request_id=current_request, rating=5, state="PUBLICADA")
        await _review(db_session, request_id=rejected_request, rating=1, state="OCULTA")
        # Same month last year, but after the day being compared.
        late_request = await _request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            state="FINALIZADA",
            created_at=datetime(2025, 10, 16, 1, tzinfo=LOCAL_ZONE),
            fecha_respuesta=datetime(2025, 10, 16, 2, tzinfo=LOCAL_ZONE),
            service_id=service_id,
        )
        assert late_request is not None
        await db_session.commit()

        new_account = await fixture["client"].get(DASHBOARD_PATH)
        await db_session.execute(
            text(
                "UPDATE public.colaborador SET created_at='2024-01-01T00:00:00Z' "
                "WHERE colaborador_id=:id"
            ),
            {"id": collaborator_id},
        )
        await db_session.commit()
        response = await fixture["client"].get(DASHBOARD_PATH)
        moving = await fixture["client"].get(DASHBOARD_PATH, params={"vista": "MAT"})
        invalid = await fixture["client"].get(DASHBOARD_PATH, params={"vista": "SEMANA"})

    assert invalid.status_code == 422
    assert new_account.json()["comparable"] is False
    assert all(item["total_anterior"] is None for item in new_account.json()["metricas"])
    assert moving.status_code == 200, moving.text
    assert moving.json()["desde"] == "2025-11-01"
    assert moving.json()["anterior_hasta"] == "2025-10-15"
    assert moving.json()["metricas"][0]["total_actual"] == 1
    assert moving.json()["metricas"][0]["total_anterior"] == 1
    assert moving.json()["metricas"][0]["serie"] == [{"semana": None, "mes": "2026-10", "valor": 1}]
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["hasta"] == "2026-10-15"
    assert payload["anterior_desde"] == "2025-10-01"
    assert payload["anterior_hasta"] == "2025-10-15"
    assert payload["solicitudes_pendientes"] == 1
    assert payload["citas_este_mes"] == 1
    assert payload["servicios_completados"] == 3
    assert payload["calificacion_promedio"] == 4.5
    assert payload["cantidad_resenas"] == 2
    assert payload["solicitud_reciente"]["servicio_nombre"] == "Asesoría inicial"
    assert set(payload["solicitud_reciente"]) == {
        "empresa_nombre",
        "servicio_nombre",
        "fecha_preferida",
        "hora_preferida",
        "created_at",
    }
    metrics = {item["clave"]: item for item in payload["metricas"]}
    assert metrics["SERVICIOS"]["total_actual"] == 1
    assert metrics["SERVICIOS"]["total_anterior"] == 1
    assert metrics["SERVICIOS"]["serie"] == [{"semana": 1, "mes": None, "valor": 1}]
    assert metrics["HORAS"]["total_actual"] == 1.5
    assert metrics["HORAS"]["total_anterior"] == 1.0
    assert metrics["HORAS"]["serie"] == [{"semana": 1, "mes": None, "valor": 1.5}]
    assert metrics["TIEMPO_RESPUESTA"]["total_actual"] == 2.0
    assert metrics["TIEMPO_RESPUESTA"]["total_anterior"] == 20.0
    assert metrics["TIEMPO_RESPUESTA"]["menor_es_mejor"] is True
    assert metrics["TIEMPO_RESPUESTA"]["serie"] == [{"semana": 1, "mes": None, "valor": 2.0}]
    assert metrics["TASA_ACEPTACION"]["total_actual"] == 50.0
    assert metrics["TASA_ACEPTACION"]["total_anterior"] == 100.0
    assert metrics["TASA_ACEPTACION"]["serie"] == [{"semana": 1, "mes": None, "valor": 50.0}]
