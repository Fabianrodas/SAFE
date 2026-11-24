"""PROD-16: ensayo de caída del proveedor de correo sobre la outbox real.

Mientras dura la caída el evento se reprograma con backoff creciente y sin
perderse; al recuperarse se entrega exactamente una vez. Si la caída persiste,
el evento termina en DEAD y deja de reclamarse.
"""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.modules.notifications.outbox import enqueue_outbox_event, run_outbox_once


async def _state(session: AsyncSession, event_id: object):
    return (
        await session.execute(
            text(
                "SELECT status,attempts,last_error_code,available_at,processed_at "
                "FROM public.outbox_event WHERE id=:id"
            ),
            {"id": event_id},
        )
    ).one()


async def _make_due(session: AsyncSession, event_id: object) -> None:
    await session.execute(
        text("UPDATE public.outbox_event SET available_at=:available_at WHERE id=:id"),
        {"id": event_id, "available_at": datetime.now(UTC) - timedelta(seconds=1)},
    )
    await session.commit()


@pytest.mark.asyncio
async def test_email_outage_retries_with_backoff_then_delivers_exactly_once(
    db_session: AsyncSession,
) -> None:
    event_id = await enqueue_outbox_event(
        db_session,
        event_type="drill.email",
        idempotency_key="drill:email:outage",
        payload={"notification_id": "drill"},
    )
    await db_session.commit()
    delivered: list[str] = []
    outage = {"active": True}

    async def send(session, event) -> None:
        if outage["active"]:
            raise ConnectionError("smtp down")
        delivered.append(str(event.id))

    factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
    handlers = {"drill.email": send}
    try:
        delays = []
        for expected_attempts in (1, 2, 3):
            before = datetime.now(UTC)
            assert await run_outbox_once(factory, handlers) == (0, 1)
            state = await _state(db_session, event_id)
            assert (state.status, state.attempts, state.last_error_code) == (
                "PENDING",
                expected_attempts,
                "HANDLER_FAILED",
            )
            delays.append((state.available_at - before).total_seconds())
            # Antes de su turno no se vuelve a reclamar.
            assert await run_outbox_once(factory, handlers) == (0, 0)
            await _make_due(db_session, event_id)
        assert delays[0] < delays[1] < delays[2], delays

        outage["active"] = False
        assert await run_outbox_once(factory, handlers) == (1, 0)
        state = await _state(db_session, event_id)
        assert state.status == "PROCESSED" and state.processed_at is not None
        assert await run_outbox_once(factory, handlers) == (0, 0)
        assert delivered == [str(event_id)]
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE id=:id"), {"id": event_id}
        )
        await db_session.commit()


@pytest.mark.asyncio
async def test_persistent_outage_ends_dead_and_stops_retrying(db_session: AsyncSession) -> None:
    event_id = await enqueue_outbox_event(
        db_session,
        event_type="drill.email",
        idempotency_key="drill:email:dead",
        payload={"notification_id": "drill"},
    )
    await db_session.execute(
        text("UPDATE public.outbox_event SET attempts=9 WHERE id=:id"), {"id": event_id}
    )
    await db_session.commit()

    async def send(session, event) -> None:
        raise ConnectionError("smtp down")

    factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
    try:
        assert await run_outbox_once(factory, {"drill.email": send}) == (0, 1)
        state = await _state(db_session, event_id)
        assert (state.status, state.attempts) == ("DEAD", 10)
        await _make_due(db_session, event_id)
        assert await run_outbox_once(factory, {"drill.email": send}) == (0, 0)
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE id=:id"), {"id": event_id}
        )
        await db_session.commit()
