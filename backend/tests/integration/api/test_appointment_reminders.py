"""Recordatorio de cita 24 h antes: una vez por inicio, a ambas partes y de nuevo al reprogramar."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.marketplace.reminders import send_due_appointment_reminders
from tests.integration.api.test_collaborator_responses import _prepared_responses


@pytest_asyncio.fixture
async def flow(migrated_database: str, db_session: AsyncSession) -> AsyncIterator[dict[str, Any]]:
    async with _prepared_responses(migrated_database, db_session) as fixture:
        yield fixture


async def _count(session: AsyncSession, table: str, request_id: object) -> int:
    count: int = await session.scalar(
        text(
            f"SELECT count(*) FROM public.{table} "  # noqa: S608 - fixed table names
            "WHERE tipo='APPOINTMENT_REMINDER' AND enlace_destino LIKE :link"
        ),
        {"link": f"%/solicitudes/{request_id}"},
    )
    return count


@pytest.mark.asyncio
async def test_reminder_reaches_both_parties_once_and_again_after_reschedule(
    flow: dict[str, Any],
) -> None:
    request_id = flow["accepted_request"]
    accept = await flow["client"].post(
        f"/api/v1/collaborators/me/requests/{request_id}/accept",
        json={"enlace_reunion": "https://meet.example/safe-session"},
        headers={"X-CSRF-Token": str(flow["csrf"])},
    )
    assert accept.status_code == 200, accept.text
    session: AsyncSession = flow["session"]
    now = datetime.now(UTC)
    appointment_id = await session.scalar(
        text("SELECT cita_id FROM public.cita WHERE solicitud_contacto_id=:id"),
        {"id": UUID(str(request_id))},
    )
    move = text(
        "UPDATE public.cita SET fecha_inicio=CAST(:start AS timestamptz),"
        "fecha_fin=CAST(:start AS timestamptz)+interval '1 hour' "
        "WHERE cita_id=:id"
    )
    # Fuera de la ventana de 24 h todavía no se avisa.
    await session.execute(move, {"start": now + timedelta(hours=30), "id": appointment_id})
    assert await send_due_appointment_reminders(session, now) == 0

    await session.execute(move, {"start": now + timedelta(hours=3), "id": appointment_id})
    assert await send_due_appointment_reminders(session, now) == 1
    assert await send_due_appointment_reminders(session, now) == 0
    await session.commit()
    assert await _count(session, "notificacion_empresa", request_id) == 1
    assert await _count(session, "notificacion_colaborador", request_id) == 1

    # Una reprogramación cambia el inicio y genera un nuevo recordatorio.
    await session.execute(move, {"start": now + timedelta(hours=5), "id": appointment_id})
    assert await send_due_appointment_reminders(session, now) == 1
    await session.commit()
    assert await _count(session, "notificacion_empresa", request_id) == 2
    assert await _count(session, "notificacion_colaborador", request_id) == 2

    # Volver a un horario ya avisado no repite el aviso a ninguna de las partes.
    await session.execute(move, {"start": now + timedelta(hours=3), "id": appointment_id})
    await send_due_appointment_reminders(session, now)
    await session.commit()
    assert await _count(session, "notificacion_empresa", request_id) == 2
    assert await _count(session, "notificacion_colaborador", request_id) == 2
