"""SAFE-20: avisos de Empresa y Colaborador con destino, preferencias, cursor e idempotencia."""

import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.modules.identity.email import LocalFileEmailAdapter
from app.modules.notifications.outbox import OutboxEvent, run_outbox_once
from app.modules.notifications.worker import _deliver_collaborator_notification_email
from tests.integration.api.test_collaborator_responses import _prepared_responses


@pytest_asyncio.fixture
async def flow(migrated_database: str, db_session: AsyncSession) -> AsyncIterator[dict[str, Any]]:
    async with _prepared_responses(migrated_database, db_session) as fixture:
        yield fixture


async def _company_inbox(fixture: dict[str, Any], **params: object) -> dict[str, Any]:
    response = await fixture["company_client"].get("/api/v1/notifications", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def _collaborator_inbox(fixture: dict[str, Any], **params: object) -> dict[str, Any]:
    response = await fixture["client"].get("/api/v1/collaborators/me/notifications", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


@pytest.mark.asyncio
async def test_accepting_a_request_notifies_the_company_once_with_its_destination(
    flow: dict[str, Any],
) -> None:
    request_id = flow["accepted_request"]
    accept = await flow["client"].post(
        f"/api/v1/collaborators/me/requests/{request_id}/accept",
        json={"enlace_reunion": "https://meet.example/safe-session"},
        headers={"X-CSRF-Token": str(flow["csrf"])},
    )
    assert accept.status_code == 200, accept.text

    inbox = await _company_inbox(flow)
    accepted = [item for item in inbox["items"] if item["tipo"] == "REQUEST_ACCEPTED"]
    assert len(accepted) == 1
    assert accepted[0]["enlace_destino"] == f"/app/marketplace/solicitudes/{request_id}"
    # El aviso dice a qué empresa pertenece, para abrirlo con esa empresa activa.
    owner_company = await flow["session"].scalar(
        text("SELECT empresa_id FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"),
        {"id": UUID(str(request_id))},
    )
    assert accepted[0]["empresa_id"] == str(owner_company)
    assert accepted[0]["leida"] is False
    assert inbox["unread_count"] >= 1

    # Un reintento de la misma transición falla y no agrega un segundo aviso.
    repeated = await flow["client"].post(
        f"/api/v1/collaborators/me/requests/{request_id}/accept",
        json={"enlace_reunion": "https://meet.example/safe-session"},
        headers={"X-CSRF-Token": str(flow["csrf"])},
    )
    assert repeated.status_code == 409
    again = await _company_inbox(flow)
    assert len([i for i in again["items"] if i["tipo"] == "REQUEST_ACCEPTED"]) == 1


@pytest.mark.asyncio
async def test_rejection_and_company_cancellation_reach_the_other_party(
    flow: dict[str, Any],
) -> None:
    rejected = flow["rejected_request"]
    response = await flow["client"].post(
        f"/api/v1/collaborators/me/requests/{rejected}/reject",
        json={"motivo": "No tengo disponibilidad en esa fecha."},
        headers={"X-CSRF-Token": str(flow["csrf"])},
    )
    assert response.status_code == 200, response.text
    company_items = (await _company_inbox(flow))["items"]
    assert any(
        item["tipo"] == "REQUEST_REJECTED"
        and item["enlace_destino"] == f"/app/marketplace/solicitudes/{rejected}"
        for item in company_items
    )

    cancelled = flow["accepted_request"]
    cancel = await flow["company_client"].post(
        f"/api/v1/marketplace/requests/{cancelled}/cancel",
        json={"motivo": "La empresa ya no requiere el servicio."},
        headers={"X-CSRF-Token": str(flow["company_csrf"])},
    )
    assert cancel.status_code == 200, cancel.text
    collaborator_items = (await _collaborator_inbox(flow))["items"]
    assert any(
        item["tipo"] == "CANCELLATION_RESCHEDULE"
        and item["enlace_destino"] == f"/app/solicitudes/{cancelled}"
        for item in collaborator_items
    )


@pytest.mark.asyncio
async def test_internal_preference_off_suppresses_the_company_notice(
    flow: dict[str, Any],
) -> None:
    session: AsyncSession = flow["session"]
    owner_id = await session.scalar(
        text(
            "SELECT usuario_id FROM public.empresa WHERE empresa_id="
            "(SELECT empresa_id FROM public.solicitud_contacto "
            "WHERE solicitud_contacto_id=:id)"
        ),
        {"id": UUID(str(flow["rejected_request"]))},
    )
    await session.execute(
        text(
            "INSERT INTO public.preferencia_usuario (usuario_id,notificaciones_internas) "
            "VALUES (:id,false) ON CONFLICT (usuario_id) DO UPDATE SET "
            "notificaciones_internas=false"
        ),
        {"id": owner_id},
    )
    await session.commit()
    response = await flow["client"].post(
        f"/api/v1/collaborators/me/requests/{flow['rejected_request']}/reject",
        json={"motivo": "No tengo disponibilidad en esa fecha."},
        headers={"X-CSRF-Token": str(flow["csrf"])},
    )
    assert response.status_code == 200, response.text
    items = (await _company_inbox(flow))["items"]
    assert not any(item["tipo"] == "REQUEST_REJECTED" for item in items)


@pytest.mark.asyncio
async def test_inbox_cursor_pages_without_gaps_or_repeats_and_validates(
    flow: dict[str, Any],
) -> None:
    session: AsyncSession = flow["session"]
    user_id, company_id = (
        await session.execute(
            text(
                "SELECT usuario_id,empresa_id FROM public.empresa WHERE empresa_id="
                "(SELECT empresa_id FROM public.solicitud_contacto "
                "WHERE solicitud_contacto_id=:id)"
            ),
            {"id": UUID(str(flow["accepted_request"]))},
        )
    ).one()
    for index in range(5):
        await session.execute(
            text(
                "INSERT INTO public.notificacion_empresa (empresa_id,destinatario_usuario_id,"
                "tipo,titulo,mensaje,canal,estado_envio,leida,enlace_destino,created_at) "
                "VALUES (:c,:u,'PRUEBA',:t,'m','INTERNO','ENVIADO',false,"
                "'/app/obligaciones?obligation=abc',now()-make_interval(mins=>:i))"
            ),
            {"c": company_id, "u": user_id, "t": f"Aviso {index}", "i": index},
        )
    await session.commit()

    first = await _company_inbox(flow, limit=2)
    assert len(first["items"]) == 2 and first["next_cursor"]
    seen = [item["id"] for item in first["items"]]
    cursor = first["next_cursor"]
    while cursor:
        page = await _company_inbox(flow, limit=2, cursor=cursor)
        seen += [item["id"] for item in page["items"]]
        cursor = page["next_cursor"]
    assert len(seen) == len(set(seen)) == 5
    assert first["unread_count"] == 5
    # Avisos antiguos con la URL vieja se normalizan a la ruta real del detalle.
    assert any(
        item["enlace_destino"] == "/app/obligaciones/abc" for item in first["items"]
    ) or "/app/obligaciones/abc" in str(await _company_inbox(flow, limit=100))

    invalid = await flow["company_client"].get(
        "/api/v1/notifications", params={"cursor": "no-es-un-cursor"}
    )
    assert invalid.status_code == 400


@pytest.mark.asyncio
async def test_company_cancellation_email_reaches_the_collaborator_local_mailbox(
    flow: dict[str, Any], migrated_database: str, tmp_path: Path
) -> None:
    """SAFE-20: CANCELLATION_RESCHEDULE con correo INMEDIATO debe salir por la outbox."""
    session: AsyncSession = flow["session"]
    cancelled = flow["accepted_request"]
    cancel = await flow["company_client"].post(
        f"/api/v1/marketplace/requests/{cancelled}/cancel",
        json={"motivo": "La empresa ya no requiere el servicio."},
        headers={"X-CSRF-Token": str(flow["company_csrf"])},
    )
    assert cancel.status_code == 200, cancel.text
    notification_id = await session.scalar(
        text(
            "SELECT notificacion_colaborador_id FROM public.notificacion_colaborador "
            "WHERE tipo='CANCELLATION_RESCHEDULE' AND enlace_destino=:destination"
        ),
        {"destination": f"/app/solicitudes/{cancelled}"},
    )
    assert notification_id is not None

    settings = Settings(_env_file=None, database_url=migrated_database, email_sink_dir=tmp_path)
    adapter = LocalFileEmailAdapter(settings)
    factory = async_sessionmaker(session.bind, expire_on_commit=False)

    async def deliver(worker_session: AsyncSession, event: OutboxEvent) -> None:
        await _deliver_collaborator_notification_email(worker_session, event, adapter)

    await run_outbox_once(
        factory,
        {"collaborator.notification_email_requested": deliver},
        limit=100,
        event_types=["collaborator.notification_email_requested"],
    )
    status = await session.scalar(
        text("SELECT status FROM public.outbox_event WHERE payload->>'notification_id'=:id"),
        {"id": str(notification_id)},
    )
    messages = [
        json.loads(path.read_text(encoding="utf-8"))
        for path in tmp_path.glob("notification-*.json")
    ]

    assert status == "PROCESSED"
    cancellation = [
        message
        for message in messages
        if message["subject"] == "Hay un cambio en una de tus solicitudes de SAFE"
    ]
    assert len(cancellation) == 1
    assert "canceló la solicitud" in cancellation[0]["notification"]


async def _set_company_channels(
    flow: dict[str, Any], *, internas: bool, correo: bool, contacto: bool = True
) -> UUID:
    session: AsyncSession = flow["session"]
    owner_id = await session.scalar(
        text(
            "SELECT usuario_id FROM public.empresa WHERE empresa_id="
            "(SELECT empresa_id FROM public.solicitud_contacto "
            "WHERE solicitud_contacto_id=:id)"
        ),
        {"id": UUID(str(flow["rejected_request"]))},
    )
    assert owner_id is not None
    await session.execute(
        text(
            "INSERT INTO public.preferencia_usuario "
            "(usuario_id,notificaciones_internas,notificaciones_correo,notificaciones_contacto) "
            "VALUES (:id,:internas,:correo,:contacto) ON CONFLICT (usuario_id) DO UPDATE SET "
            "notificaciones_internas=:internas,notificaciones_correo=:correo,"
            "notificaciones_contacto=:contacto"
        ),
        {"id": owner_id, "internas": internas, "correo": correo, "contacto": contacto},
    )
    await session.commit()
    return UUID(str(owner_id))


async def _reject(flow: dict[str, Any]) -> None:
    response = await flow["client"].post(
        f"/api/v1/collaborators/me/requests/{flow['rejected_request']}/reject",
        json={"motivo": "No tengo disponibilidad en esa fecha."},
        headers={"X-CSRF-Token": str(flow["csrf"])},
    )
    assert response.status_code == 200, response.text


async def _company_emails_for(flow: dict[str, Any], owner_id: UUID) -> list[dict[str, Any]]:
    session: AsyncSession = flow["session"]
    rows = await session.execute(
        text(
            "SELECT notification.canal,notification.leida FROM public.outbox_event event "
            "JOIN public.notificacion_empresa notification "
            "ON notification.notificacion_empresa_id="
            "CAST(event.payload->>'notification_id' AS uuid) "
            "WHERE event.event_type='notification.email_requested' "
            "AND notification.destinatario_usuario_id=:owner "
            "AND notification.tipo='REQUEST_REJECTED'"
        ),
        {"owner": owner_id},
    )
    return [dict(row) for row in rows.mappings()]


@pytest.mark.asyncio
async def test_company_email_is_sent_when_only_the_inbox_is_turned_off(
    flow: dict[str, Any],
) -> None:
    """SAFE-20: interno apagado no debe apagar el correo; la bandeja y el contador no cambian."""
    owner_id = await _set_company_channels(flow, internas=False, correo=True)
    before = await _company_inbox(flow)

    await _reject(flow)

    after = await _company_inbox(flow)
    assert not any(item["tipo"] == "REQUEST_REJECTED" for item in after["items"])
    assert after["unread_count"] == before["unread_count"]
    assert await _company_emails_for(flow, owner_id) == [{"canal": "CORREO", "leida": True}]


@pytest.mark.asyncio
async def test_company_inbox_without_email_queues_no_email(flow: dict[str, Any]) -> None:
    owner_id = await _set_company_channels(flow, internas=True, correo=False)

    await _reject(flow)

    items = (await _company_inbox(flow))["items"]
    assert any(item["tipo"] == "REQUEST_REJECTED" for item in items)
    assert await _company_emails_for(flow, owner_id) == []


@pytest.mark.asyncio
async def test_contact_preference_off_silences_every_company_channel(
    flow: dict[str, Any],
) -> None:
    owner_id = await _set_company_channels(flow, internas=True, correo=True, contacto=False)

    await _reject(flow)

    items = (await _company_inbox(flow))["items"]
    assert not any(item["tipo"] == "REQUEST_REJECTED" for item in items)
    assert await _company_emails_for(flow, owner_id) == []
