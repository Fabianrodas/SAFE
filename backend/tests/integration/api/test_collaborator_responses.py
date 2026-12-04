"""Collaborator decisions are serialized and persist as one transaction."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, time, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_company_registration import _login as _login_member
from tests.integration.api.test_marketplace_reservations import _prepared_marketplace
from tests.integration.api.test_marketplace_search import _create_professional

BASE_PATH = "/api/v1/collaborators/me/requests"


async def _insert_decision_request(
    session: AsyncSession,
    *,
    company_id: UUID,
    collaborator_id: UUID,
    service_id: UUID,
    booking_date,
    start_time: time,
    state: str = "ENVIADA",
) -> UUID:
    service = (
        (
            await session.execute(
                text(
                    "SELECT service.nombre,service.descripcion,service.duracion_estimada_minutos,"
                    "service.modalidad::text AS modalidad,professional.zona_horaria "
                    "FROM public.servicio_profesional service "
                    "JOIN public.colaborador professional USING (colaborador_id) "
                    "WHERE service.servicio_id=:service_id"
                ),
                {"service_id": service_id},
            )
        )
        .mappings()
        .one()
    )
    timezone_name = service["zona_horaria"] or "America/Guayaquil"
    local_start = datetime.combine(booking_date, start_time).replace(tzinfo=ZoneInfo(timezone_name))
    slot_start = local_start.astimezone(UTC)
    request_id = await session.scalar(
        text(
            "INSERT INTO public.solicitud_contacto "
            "(empresa_id,colaborador_id,servicio_id,fecha_preferida,hora_preferida,"
            "descripcion,estado,fecha_slot_inicio,fecha_slot_fin,monto_cotizado,"
            "servicio_nombre_cotizado,servicio_descripcion_cotizada,duracion_cotizada_minutos,"
            "modalidad_cotizada,zona_horaria_cotizada) "
            "VALUES (:company,:collaborator,:service,:booking_date,:start_time,"
            "'Solicitud de prueba con horario reservado',:state,:slot_start,:slot_end,67.25,"
            ":service_name,:service_description,:duration,"
            "CAST(:modality AS public.modalidad_atencion_enum),:timezone) "
            "RETURNING solicitud_contacto_id"
        ),
        {
            "company": company_id,
            "collaborator": collaborator_id,
            "service": service_id,
            "booking_date": booking_date,
            "start_time": start_time,
            "state": state,
            "slot_start": slot_start,
            "slot_end": slot_start + timedelta(minutes=service["duracion_estimada_minutos"]),
            "service_name": service["nombre"],
            "service_description": service["descripcion"],
            "duration": service["duracion_estimada_minutos"],
            "modality": service["modalidad"],
            "timezone": timezone_name,
        },
    )
    assert request_id is not None
    return request_id


async def _insert_payment(
    session: AsyncSession,
    *,
    request_id: UUID,
    state: str = "APROBADO",
    provider: str = "SAFE_MOCK",
) -> UUID:
    payment_id = await session.scalar(
        text(
            "INSERT INTO public.pago "
            "(solicitud_contacto_id,tipo_pago,monto,moneda,proveedor,referencia_transaccion,"
            "estado,fecha_confirmacion,comision_porcentaje,comision,neto_profesional) "
            "VALUES (:request,'CONTACTO_PROFESIONAL',67.25,'USD',:provider,:reference,:state,"
            "CASE WHEN CAST(:state AS varchar(20))='PENDIENTE' THEN NULL "
            "ELSE clock_timestamp() END,0,0,67.25) "
            "RETURNING pago_id"
        ),
        {
            "request": request_id,
            "provider": provider,
            "reference": f"decision-test-{uuid4().hex}",
            "state": state,
        },
    )
    assert payment_id is not None
    return payment_id


@asynccontextmanager
async def _prepared_responses(migrated_database: str, db_session: AsyncSession):
    async with _prepared_marketplace(migrated_database, db_session) as base:
        collaborator_user_id = base["profiles"][0][0]
        collaborator_id = base["professional_id"]
        service_id = base["service_id"]
        company_id = UUID(str(base["company_id"]))
        booking_date = base["booking_date"]
        collaborator_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": collaborator_user_id},
        )
        assert collaborator_email is not None

        accepted_request = await _insert_decision_request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            service_id=service_id,
            booking_date=booking_date,
            start_time=time(9),
        )
        rejected_request = await _insert_decision_request(
            db_session,
            company_id=company_id,
            collaborator_id=collaborator_id,
            service_id=service_id,
            booking_date=booking_date,
            start_time=time(10),
        )
        payment_id = await _insert_payment(db_session, request_id=accepted_request)

        foreign_profile = await _create_professional(
            db_session,
            names=("Otra", "Colaboradora"),
            specialty_code="TRIBUTARIO",
            rate=70,
            profession="Contadora",
            active_service=True,
        )
        base["profiles"].append(foreign_profile)
        foreign_service_id = await db_session.scalar(
            text(
                "SELECT servicio_id FROM public.servicio_profesional "
                "WHERE colaborador_id=:id AND activo LIMIT 1"
            ),
            {"id": foreign_profile[2]},
        )
        foreign_request = await _insert_decision_request(
            db_session,
            company_id=company_id,
            collaborator_id=foreign_profile[2],
            service_id=foreign_service_id,
            booking_date=booking_date,
            start_time=time(9),
        )
        await db_session.commit()

        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as collaborator_client:
            csrf = await _login_member(collaborator_client, collaborator_email)
            try:
                yield {
                    **base,
                    "company_client": base["client"],
                    "client": collaborator_client,
                    "csrf": csrf,
                    "accepted_request": accepted_request,
                    "rejected_request": rejected_request,
                    "payment_id": payment_id,
                    "foreign_request": foreign_request,
                    "settings": settings,
                    "session": db_session,
                    "company_csrf": base["csrf"],
                }
            finally:
                await db_session.execute(
                    text(
                        "DELETE FROM public.pago payment USING public.solicitud_contacto request "
                        "WHERE payment.solicitud_contacto_id=request.solicitud_contacto_id "
                        "AND request.colaborador_id=ANY(:ids)"
                    ),
                    {"ids": [profile[2] for profile in base["profiles"]]},
                )
                await db_session.commit()


@pytest_asyncio.fixture
async def collaborator_responses(
    migrated_database: str, db_session: AsyncSession
) -> AsyncIterator[dict[str, object]]:
    async with _prepared_responses(migrated_database, db_session) as fixture:
        yield fixture


def _headers(fixture: dict[str, object]) -> dict[str, str]:
    return {"X-CSRF-Token": str(fixture["csrf"])}


@pytest.mark.asyncio
async def test_accept_revalidates_slot_and_atomically_releases_contact_and_creates_citation(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    client = fixture["client"]
    request_id = fixture["accepted_request"]

    meeting_link = "https://meet.example/safe-session"
    response = await client.post(
        f"{BASE_PATH}/{request_id}/accept",
        json={"enlace_reunion": meeting_link},
        headers=_headers(fixture),
    )

    assert response.status_code == 200, response.text
    request = response.json()
    assert request["estado"] == "CONTACTO_LIBERADO"
    assert request["fecha_respuesta"] is not None
    assert request["contacto_liberado_at"] is not None
    assert request["empresa"]["contacto"]["correo"] is not None
    assert request["cita"]["estado"] == "CONFIRMADA"
    assert request["cita"]["enlace_reunion"] == meeting_link
    assert request["cita"]["fecha_inicio"] < request["cita"]["fecha_fin"]
    company_view = await fixture["company_client"].get(f"/api/v1/marketplace/requests/{request_id}")
    assert company_view.status_code == 200, company_view.text
    assert company_view.json()["cita"]["enlace_reunion"] == meeting_link
    persisted = (
        (
            await db_session.execute(
                text(
                    "SELECT request.estado,count(appointment.cita_id) AS appointments "
                    "FROM public.solicitud_contacto request LEFT JOIN public.cita appointment "
                    "USING (solicitud_contacto_id) WHERE request.solicitud_contacto_id=:id "
                    "GROUP BY request.estado"
                ),
                {"id": request_id},
            )
        )
        .mappings()
        .one()
    )
    assert persisted["estado"] == "CONTACTO_LIBERADO"
    assert persisted["appointments"] == 1


@pytest.mark.parametrize(
    "meeting_link",
    [
        "http://meet.example/session",
        "javascript:alert(1)",
        "https://user:pass@meet.example/session",
    ],
)
@pytest.mark.asyncio
async def test_accept_rejects_non_https_meeting_links_without_changing_request(
    collaborator_responses: dict[str, object],
    db_session: AsyncSession,
    meeting_link: str,
) -> None:
    fixture = collaborator_responses
    request_id = fixture["accepted_request"]
    response = await fixture["client"].post(
        f"{BASE_PATH}/{request_id}/accept",
        json={"enlace_reunion": meeting_link},
        headers=_headers(fixture),
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert "enlace_reunion" in response.json()["error"]["field_errors"]
    state = await db_session.scalar(
        text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
        {"id": request_id},
    )
    assert state == "ENVIADA"


@pytest.mark.asyncio
async def test_accept_rejects_meeting_link_for_in_person_service(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    await db_session.execute(
        text("UPDATE public.servicio_profesional SET modalidad='PRESENCIAL' WHERE servicio_id=:id"),
        {"id": fixture["service_id"]},
    )
    await db_session.execute(
        text(
            "UPDATE public.solicitud_contacto SET modalidad_cotizada='PRESENCIAL' "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"id": fixture["accepted_request"]},
    )
    await db_session.commit()

    response = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['accepted_request']}/accept",
        json={"enlace_reunion": "https://meet.example/safe-session"},
        headers=_headers(fixture),
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "COLLABORATOR_MEETING_LINK_REQUIRES_VIRTUAL"
    state = await db_session.scalar(
        text(
            "SELECT request.estado FROM public.solicitud_contacto request "
            "WHERE request.solicitud_contacto_id=:id"
        ),
        {"id": fixture["accepted_request"]},
    )
    assert state == "ENVIADA"


@pytest.mark.asyncio
async def test_accept_requires_and_saves_the_in_person_meeting_location(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    request_id = fixture["accepted_request"]
    await db_session.execute(
        text(
            "UPDATE public.solicitud_contacto SET modalidad_cotizada='PRESENCIAL' "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"id": request_id},
    )
    await db_session.commit()

    missing_location = await fixture["client"].post(
        f"{BASE_PATH}/{request_id}/accept", headers=_headers(fixture)
    )
    assert missing_location.status_code == 422
    assert missing_location.json()["error"]["code"] == "COLLABORATOR_MEETING_LOCATION_REQUIRED"
    assert missing_location.json()["error"]["field_errors"]["ubicacion"]

    accepted = await fixture["client"].post(
        f"{BASE_PATH}/{request_id}/accept",
        json={"ubicacion": "Av. Amazonas y Naciones Unidas, Quito"},
        headers=_headers(fixture),
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["cita"]["ubicacion"] == "Av. Amazonas y Naciones Unidas, Quito"
    assert accepted.json()["cita"]["zona_horaria"] == "America/Guayaquil"


@pytest.mark.asyncio
async def test_accept_honors_a_paid_slot_after_the_collaborator_changes_schedule(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    original_service_name = await db_session.scalar(
        text("SELECT nombre FROM public.servicio_profesional WHERE servicio_id=:id"),
        {"id": fixture["service_id"]},
    )
    await db_session.execute(
        text("UPDATE public.horario_disponibilidad SET activo=false WHERE colaborador_id=:id"),
        {"id": fixture["professional_id"]},
    )
    await db_session.execute(
        text(
            "UPDATE public.colaborador SET zona_horaria='America/Mexico_City' "
            "WHERE colaborador_id=:id"
        ),
        {"id": fixture["professional_id"]},
    )
    await db_session.execute(
        text(
            "UPDATE public.servicio_profesional SET nombre='Servicio editado',"
            "duracion_estimada_minutos=90,modalidad='PRESENCIAL',activo=false "
            "WHERE servicio_id=:id"
        ),
        {"id": fixture["service_id"]},
    )
    await db_session.commit()

    response = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['accepted_request']}/accept", headers=_headers(fixture)
    )

    assert response.status_code == 200, response.text
    assert response.json()["estado"] == "CONTACTO_LIBERADO"
    assert response.json()["cita"]["estado"] == "CONFIRMADA"
    assert response.json()["servicio"]["nombre"] == original_service_name
    assert response.json()["servicio"]["duracion_estimada_minutos"] == 60
    assert response.json()["servicio"]["modalidad"] == "VIRTUAL"
    assert response.json()["cita"]["zona_horaria"] == "America/Guayaquil"
    assert response.json()["cita"]["fecha_fin"] > response.json()["cita"]["fecha_inicio"]
    company_view = await fixture["company_client"].get(
        f"/api/v1/marketplace/requests/{fixture['accepted_request']}"
    )
    assert company_view.status_code == 200, company_view.text
    assert company_view.json()["servicio"]["nombre"] == original_service_name
    assert company_view.json()["cita"]["zona_horaria"] == "America/Guayaquil"
    state = await db_session.scalar(
        text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
        {"id": fixture["accepted_request"]},
    )
    assert state == "CONTACTO_LIBERADO"


@pytest.mark.asyncio
async def test_accept_rejects_an_active_payment_hold_for_the_same_slot(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    request_id = await _insert_decision_request(
        db_session,
        company_id=UUID(str(fixture["company_id"])),
        collaborator_id=fixture["professional_id"],
        service_id=fixture["service_id"],
        booking_date=fixture["booking_date"],
        start_time=time(9),
        state="PENDIENTE_PAGO",
    )
    await db_session.execute(
        text(
            "UPDATE public.solicitud_contacto "
            "SET hold_expira_at=clock_timestamp()+interval '5 minutes' "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"id": request_id},
    )
    await db_session.commit()

    response = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['accepted_request']}/accept", headers=_headers(fixture)
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE"
    state = await db_session.scalar(
        text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
        {"id": fixture["accepted_request"]},
    )
    assert state == "ENVIADA"
    await db_session.execute(
        text("DELETE FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
        {"id": request_id},
    )
    await db_session.commit()


@pytest.mark.asyncio
async def test_accept_rejects_another_paid_request_for_the_same_slot(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    conflicting_request = await _insert_decision_request(
        db_session,
        company_id=UUID(str(fixture["company_id"])),
        collaborator_id=fixture["professional_id"],
        service_id=fixture["service_id"],
        booking_date=fixture["booking_date"],
        start_time=time(9),
    )
    await _insert_payment(db_session, request_id=conflicting_request)
    await db_session.commit()

    collaborator_view = await fixture["client"].get(f"{BASE_PATH}/{fixture['accepted_request']}")
    company_view = await fixture["company_client"].get(
        f"/api/v1/marketplace/requests/{fixture['accepted_request']}"
    )
    assert collaborator_view.status_code == 200, collaborator_view.text
    assert company_view.status_code == 200, company_view.text
    assert collaborator_view.json()["conflicto_horario"] is True
    assert company_view.json()["conflicto_horario"] is True

    response = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['accepted_request']}/accept", headers=_headers(fixture)
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE"
    assert response.json()["error"]["message"] == (
        "Ese horario ya está ocupado. Contacta a la empresa para acordar otro."
    )

    rejection = await fixture["client"].post(
        f"{BASE_PATH}/{conflicting_request}/reject",
        json={"motivo": "El horario coincide con otra solicitud pagada"},
        headers=_headers(fixture),
    )
    assert rejection.status_code == 200, rejection.text
    assert rejection.json()["estado"] == "RECHAZADA"
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.pago WHERE solicitud_contacto_id=:id"),
            {"id": conflicting_request},
        )
        == "REEMBOLSADO"
    )
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.evento_pago_mock WHERE pago_id=:id"),
            {
                "id": (
                    await db_session.scalar(
                        text("SELECT pago_id FROM public.pago WHERE solicitud_contacto_id=:id"),
                        {"id": conflicting_request},
                    )
                )
            },
        )
        == 1
    )
    accepted = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['accepted_request']}/accept", headers=_headers(fixture)
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["estado"] == "CONTACTO_LIBERADO"
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.cita WHERE colaborador_id=:id"),
            {"id": fixture["professional_id"]},
        )
        == 1
    )


@pytest.mark.asyncio
async def test_reject_requires_bounded_reason_and_refunds_one_safe_mock_payment_once(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    client = fixture["client"]
    request_id = fixture["accepted_request"]
    path = f"{BASE_PATH}/{request_id}/reject"

    short = await client.post(path, json={"motivo": "no"}, headers=_headers(fixture))
    extra = await client.post(
        path,
        json={"motivo": "No puedo atender en este horario", "payment_id": "attacker"},
        headers=_headers(fixture),
    )
    assert short.status_code == extra.status_code == 422

    rejected = await client.post(
        path,
        json={"motivo": "No puedo atender en este horario"},
        headers=_headers(fixture),
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["estado"] == "RECHAZADA"
    assert rejected.json()["motivo_rechazo"] == "No puedo atender en este horario"
    assert rejected.json()["empresa"]["contacto"] is None

    payment = (
        await db_session.execute(
            text("SELECT estado FROM public.pago WHERE pago_id=:id"),
            {"id": fixture["payment_id"]},
        )
    ).scalar_one()
    assert payment == "REEMBOLSADO"
    refund_events = await db_session.execute(
        text(
            "SELECT tipo_evento,proveedor_evento_id FROM public.evento_pago_mock WHERE pago_id=:id"
        ),
        {"id": fixture["payment_id"]},
    )
    events = refund_events.mappings().all()
    assert len(events) == 1
    assert events[0]["tipo_evento"] == "payment.refunded"

    repeated = await client.post(
        path,
        json={"motivo": "No puedo atender en este horario"},
        headers=_headers(fixture),
    )
    assert repeated.status_code == 409
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.evento_pago_mock WHERE pago_id=:id"),
            {"id": fixture["payment_id"]},
        )
        == 1
    )


@pytest.mark.asyncio
async def test_reject_without_payment_succeeds_but_pending_or_external_payment_fails_closed(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    client = fixture["client"]
    reason = {"motivo": "No puedo tomar este caso por carga de trabajo"}

    no_payment = await client.post(
        f"{BASE_PATH}/{fixture['rejected_request']}/reject",
        json=reason,
        headers=_headers(fixture),
    )
    assert no_payment.status_code == 200, no_payment.text

    pending_request = await _insert_decision_request(
        db_session,
        company_id=UUID(str(fixture["company_id"])),
        collaborator_id=fixture["professional_id"],
        service_id=fixture["service_id"],
        booking_date=fixture["booking_date"],
        start_time=time(11),
    )
    await _insert_payment(db_session, request_id=pending_request, state="PENDIENTE")
    await db_session.commit()
    pending = await client.post(
        f"{BASE_PATH}/{pending_request}/reject", json=reason, headers=_headers(fixture)
    )
    assert pending.status_code == 409
    assert pending.json()["error"]["code"] == "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE"
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
            {"id": pending_request},
        )
        == "ENVIADA"
    )

    external_request = await _insert_decision_request(
        db_session,
        company_id=UUID(str(fixture["company_id"])),
        collaborator_id=fixture["professional_id"],
        service_id=fixture["service_id"],
        booking_date=fixture["booking_date"],
        start_time=time(12),
    )
    await _insert_payment(db_session, request_id=external_request, provider="EXTERNAL_PROVIDER")
    await db_session.commit()
    external = await client.post(
        f"{BASE_PATH}/{external_request}/reject", json=reason, headers=_headers(fixture)
    )
    assert external.status_code == 409
    assert external.json()["error"]["code"] == "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE"
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.pago WHERE solicitud_contacto_id=:id"),
            {"id": external_request},
        )
        == "APROBADO"
    )
    await db_session.execute(
        text("DELETE FROM public.pago WHERE solicitud_contacto_id=ANY(:ids)"),
        {"ids": [pending_request, external_request]},
    )
    await db_session.execute(
        text("DELETE FROM public.solicitud_contacto WHERE solicitud_contacto_id=ANY(:ids)"),
        {"ids": [pending_request, external_request]},
    )
    await db_session.commit()


@pytest.mark.asyncio
async def test_reject_fails_closed_if_multiple_approved_payments_exist(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    await _insert_payment(db_session, request_id=fixture["accepted_request"])
    await db_session.commit()

    response = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['accepted_request']}/reject",
        json={"motivo": "No puedo tomar este caso por carga de trabajo"},
        headers=_headers(fixture),
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE"
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
            {"id": fixture["accepted_request"]},
        )
        == "ENVIADA"
    )
    assert (
        await db_session.scalar(
            text(
                "SELECT count(*) FROM public.pago "
                "WHERE solicitud_contacto_id=:id AND estado='APROBADO'"
            ),
            {"id": fixture["accepted_request"]},
        )
        == 2
    )


@pytest.mark.asyncio
async def test_safe_mock_refund_is_disabled_outside_local_and_test_environments(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    settings = fixture["settings"]
    settings.environment = "staging"
    try:
        response = await fixture["client"].post(
            f"{BASE_PATH}/{fixture['accepted_request']}/reject",
            json={"motivo": "No puedo tomar este caso por carga de trabajo"},
            headers=_headers(fixture),
        )
    finally:
        settings.environment = "local"

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE"
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
            {"id": fixture["accepted_request"]},
        )
        == "ENVIADA"
    )
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.pago WHERE pago_id=:id"),
            {"id": fixture["payment_id"]},
        )
        == "APROBADO"
    )
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.evento_pago_mock WHERE pago_id=:id"),
            {"id": fixture["payment_id"]},
        )
        == 0
    )


@pytest.mark.asyncio
async def test_accept_and_reject_routes_enforce_auth_csrf_role_and_ownership(
    collaborator_responses: dict[str, object],
) -> None:
    fixture = collaborator_responses
    accepted = fixture["accepted_request"]
    anonymous_settings = Settings(
        _env_file=None,
        database_url=str(fixture["settings"].database_url),
    )
    async with api_client(anonymous_settings) as anonymous:
        assert (await anonymous.post(f"{BASE_PATH}/{accepted}/accept")).status_code == 401
        assert (
            await anonymous.post(
                f"{BASE_PATH}/{accepted}/reject", json={"motivo": "No puedo tomar este caso"}
            )
        ).status_code == 401

    company = await fixture["company_client"].post(
        f"{BASE_PATH}/{accepted}/accept",
        headers={"X-CSRF-Token": str(fixture["company_csrf"])},
    )
    assert company.status_code in {403, 419}

    no_csrf = await fixture["client"].post(f"{BASE_PATH}/{accepted}/accept")
    assert no_csrf.status_code in {403, 419}

    injected_state = await fixture["client"].post(
        f"{BASE_PATH}/{accepted}/accept",
        json={"estado": "CONTACTO_LIBERADO", "motivo_rechazo": "manipulado"},
        headers=_headers(fixture),
    )
    assert injected_state.status_code == 422

    foreign = await fixture["client"].post(
        f"{BASE_PATH}/{fixture['foreign_request']}/accept", headers=_headers(fixture)
    )
    assert foreign.status_code == 404
    assert foreign.json()["error"]["code"] == "COLLABORATOR_REQUEST_NOT_FOUND"


@pytest.mark.asyncio
async def test_reject_after_accept_is_a_conflict_and_does_not_create_refund(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    client = fixture["client"]
    request_id = fixture["accepted_request"]
    accepted = await client.post(f"{BASE_PATH}/{request_id}/accept", headers=_headers(fixture))
    rejected = await client.post(
        f"{BASE_PATH}/{request_id}/reject",
        json={"motivo": "No puedo atender este horario"},
        headers=_headers(fixture),
    )
    assert accepted.status_code == 200, accepted.text
    assert rejected.status_code == 409
    assert rejected.json()["error"]["code"] == "COLLABORATOR_REQUEST_ALREADY_RESPONDED"
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.evento_pago_mock WHERE pago_id=:id"),
            {"id": fixture["payment_id"]},
        )
        == 0
    )


@pytest.mark.asyncio
async def test_double_accept_race_creates_exactly_one_confirmed_appointment(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    path = f"{BASE_PATH}/{fixture['accepted_request']}/accept"
    first, second = await asyncio.gather(
        fixture["client"].post(path, headers=_headers(fixture)),
        fixture["client"].post(path, headers=_headers(fixture)),
    )
    statuses = sorted([first.status_code, second.status_code])
    assert statuses == [200, 409]
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.cita WHERE solicitud_contacto_id=:id"),
            {"id": fixture["accepted_request"]},
        )
        == 1
    )


@pytest.mark.asyncio
async def test_two_requests_for_same_slot_cannot_both_be_accepted(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    conflicting_request = await _insert_decision_request(
        db_session,
        company_id=UUID(str(fixture["company_id"])),
        collaborator_id=fixture["professional_id"],
        service_id=fixture["service_id"],
        booking_date=fixture["booking_date"],
        start_time=time(9),
    )
    await db_session.commit()
    results = await asyncio.gather(
        fixture["client"].post(
            f"{BASE_PATH}/{fixture['accepted_request']}/accept", headers=_headers(fixture)
        ),
        fixture["client"].post(
            f"{BASE_PATH}/{conflicting_request}/accept", headers=_headers(fixture)
        ),
    )
    assert sorted(result.status_code for result in results) == [200, 409]
    assert (
        await db_session.scalar(
            text(
                "SELECT count(*) FROM public.cita WHERE colaborador_id=:id AND fecha_inicio=:start"
            ),
            {
                "id": fixture["professional_id"],
                "start": datetime.combine(fixture["booking_date"], time(9))
                .replace(tzinfo=ZoneInfo("America/Guayaquil"))
                .astimezone(UTC),
            },
        )
        == 1
    )
    assert (
        await db_session.scalar(
            text(
                "SELECT count(*) FROM public.solicitud_contacto "
                "WHERE solicitud_contacto_id=ANY(:ids) "
                "AND estado='CONTACTO_LIBERADO'"
            ),
            {"ids": [fixture["accepted_request"], conflicting_request]},
        )
        == 1
    )
    await db_session.execute(
        text("DELETE FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
        {"id": conflicting_request},
    )
    await db_session.commit()


@pytest.mark.asyncio
async def test_complete_requires_ended_appointment_and_unlocks_one_review(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    request_id = fixture["accepted_request"]
    path = f"{BASE_PATH}/{request_id}/complete"
    client = fixture["client"]

    no_csrf = await client.post(path)
    assert no_csrf.status_code in {403, 419}
    async with api_client(fixture["settings"]) as anonymous:
        unauthenticated = await anonymous.post(path)
    assert unauthenticated.status_code == 401
    wrong_role = await fixture["company_client"].post(
        path, headers={"X-CSRF-Token": str(fixture["company_csrf"])}
    )
    assert wrong_role.status_code == 403
    foreign = await client.post(
        f"{BASE_PATH}/{fixture['foreign_request']}/complete", headers=_headers(fixture)
    )
    assert foreign.status_code == 404
    not_accepted = await client.post(path, headers=_headers(fixture))
    assert not_accepted.status_code == 409
    assert not_accepted.json()["error"]["code"] == "COLLABORATOR_REQUEST_NOT_COMPLETABLE"

    accepted = await client.post(f"{BASE_PATH}/{request_id}/accept", headers=_headers(fixture))
    assert accepted.status_code == 200, accepted.text
    future = await client.post(path, headers=_headers(fixture))
    assert future.status_code == 409
    assert future.json()["error"]["code"] == "COLLABORATOR_APPOINTMENT_NOT_ENDED"

    await db_session.execute(
        text("UPDATE public.cita SET estado='CANCELADA' WHERE solicitud_contacto_id=:id"),
        {"id": request_id},
    )
    await db_session.commit()
    cancelled = await client.post(path, headers=_headers(fixture))
    assert cancelled.status_code == 409
    assert cancelled.json()["error"]["code"] == "COLLABORATOR_REQUEST_NOT_COMPLETABLE"

    await db_session.execute(
        text(
            "UPDATE public.cita SET estado='CONFIRMADA',"
            "fecha_inicio=clock_timestamp()-interval '2 hours',"
            "fecha_fin=clock_timestamp()-interval '1 hour' "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"id": request_id},
    )
    await db_session.commit()
    completed = await client.post(path, headers=_headers(fixture))
    assert completed.status_code == 200, completed.text
    assert completed.json()["estado"] == "FINALIZADA"
    assert completed.json()["cita"]["estado"] == "COMPLETADA"

    duplicate = await client.post(path, headers=_headers(fixture))
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "COLLABORATOR_REQUEST_NOT_COMPLETABLE"
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.cita WHERE solicitud_contacto_id=:id"),
            {"id": request_id},
        )
        == 1
    )

    review = await fixture["company_client"].post(
        f"/api/v1/marketplace/requests/{request_id}/reviews",
        headers={"X-CSRF-Token": str(fixture["company_csrf"])},
        json={"calificacion": 5, "comentario": "Servicio de prueba completado correctamente."},
    )
    assert review.status_code == 201, review.text


@pytest.mark.asyncio
async def test_concurrent_completion_finalizes_exactly_once(
    collaborator_responses: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_responses
    request_id = fixture["accepted_request"]
    client = fixture["client"]
    accepted = await client.post(f"{BASE_PATH}/{request_id}/accept", headers=_headers(fixture))
    assert accepted.status_code == 200, accepted.text
    await db_session.execute(
        text(
            "UPDATE public.cita SET fecha_inicio=clock_timestamp()-interval '2 hours',"
            "fecha_fin=clock_timestamp()-interval '1 hour' "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"id": request_id},
    )
    await db_session.commit()
    path = f"{BASE_PATH}/{request_id}/complete"
    results = await asyncio.gather(
        client.post(path, headers=_headers(fixture)),
        client.post(path, headers=_headers(fixture)),
    )
    assert sorted(result.status_code for result in results) == [200, 409]
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
            {"id": request_id},
        )
        == "FINALIZADA"
    )
