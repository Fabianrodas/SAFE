"""Transactional outbox contract against disposable PostgreSQL."""

import logging
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.modules.notifications.outbox import (
    claim_outbox_events,
    complete_outbox_event,
    enqueue_outbox_event,
    retry_outbox_event,
    run_outbox_once,
)


async def test_outbox_enqueue_is_idempotent_and_claim_is_durable(db_session) -> None:
    payload = {"notification_id": "9dd97499-73c9-4b45-9ae6-2578df67e971"}
    first_id = await enqueue_outbox_event(
        db_session,
        event_type="notification.email_requested",
        idempotency_key="test:notification:1",
        payload=payload,
    )
    duplicate_id = await enqueue_outbox_event(
        db_session,
        event_type="notification.email_requested",
        idempotency_key="test:notification:1",
        payload=payload,
    )
    await db_session.commit()

    assert first_id is not None
    assert duplicate_id is None

    claimed = await claim_outbox_events(db_session, limit=10)
    await db_session.commit()
    assert [event.id for event in claimed] == [first_id]
    assert claimed[0].attempts == 1

    # An uncompleted claim becomes available after its lease expires, including
    # after process death between claim and handling.
    await db_session.execute(
        text("UPDATE public.outbox_event SET locked_at=now()-interval '10 minutes' WHERE id=:id"),
        {"id": first_id},
    )
    await db_session.commit()
    reclaimed = await claim_outbox_events(db_session, limit=10)
    await db_session.commit()
    assert [event.id for event in reclaimed] == [first_id]
    assert reclaimed[0].attempts == 2

    # The first worker's claim is stale: it can no longer complete the event.
    assert await complete_outbox_event(db_session, claimed[0]) is False
    assert await complete_outbox_event(db_session, reclaimed[0]) is True
    await db_session.commit()
    assert await claim_outbox_events(db_session, limit=10) == []


@pytest.mark.parametrize("action", ["complete", "retry"])
async def test_worker_cannot_update_expired_claim_before_reclaim(db_session, action) -> None:
    event_id = await enqueue_outbox_event(
        db_session,
        event_type="test.expired_claim",
        idempotency_key=f"test:expired-claim:{uuid4()}",
        payload={},
    )
    await db_session.commit()
    assert event_id is not None

    (event,) = await claim_outbox_events(
        db_session, lease_seconds=0, event_types={"test.expired_claim"}
    )
    await db_session.commit()

    try:
        if action == "complete":
            assert await complete_outbox_event(db_session, event) is False
        else:
            await retry_outbox_event(db_session, event, error_code="STALE", max_attempts=1)
        row = (
            await db_session.execute(
                text(
                    "SELECT status, locked_at, last_error_code FROM public.outbox_event "
                    "WHERE id=:id"
                ),
                {"id": event_id},
            )
        ).one()
        assert row.status == "PENDING"
        assert row.locked_at == event.claimed_at
        assert row.last_error_code is None
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE id=:id"), {"id": event_id}
        )
        await db_session.commit()


async def test_worker_retries_failed_handler_without_leaking_exception(db_session) -> None:
    event_id = await enqueue_outbox_event(
        db_session,
        event_type="test.failure",
        idempotency_key="test:worker:failure",
        payload={"safe": True},
    )
    await db_session.commit()
    assert event_id is not None

    async def fail(session, event) -> None:
        raise RuntimeError("must not persist exception text")

    # A real async_sessionmaker is needed by the worker's lease/handler lifecycle.
    factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
    succeeded, failed = await run_outbox_once(factory, {"test.failure": fail})
    assert (succeeded, failed) == (0, 1)
    state = (
        await db_session.execute(
            text("SELECT status,attempts,last_error_code FROM public.outbox_event WHERE id=:id"),
            {"id": event_id},
        )
    ).one()
    assert state.status == "PENDING"
    assert state.attempts == 1
    assert state.last_error_code == "HANDLER_FAILED"
    await db_session.execute(text("DELETE FROM public.outbox_event WHERE id=:id"), {"id": event_id})
    await db_session.commit()


async def test_worker_logs_batch_counts_without_event_payload(db_session, caplog) -> None:
    event_id = await enqueue_outbox_event(
        db_session,
        event_type="test.success",
        idempotency_key=f"test:worker:success:{uuid4()}",
        payload={"private": "do-not-log"},
    )
    await db_session.commit()
    assert event_id is not None

    async def succeed(session, event) -> None:
        return None

    caplog.set_level(logging.INFO, logger="app.modules.notifications.outbox")
    factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
    succeeded, _failed = await run_outbox_once(factory, {"test.success": succeed})

    assert succeeded >= 1
    summary = next(
        record
        for record in caplog.records
        if getattr(record, "event", None) == "outbox_batch_completed"
    )
    assert summary.context["succeeded"] >= 1
    assert "do-not-log" not in summary.getMessage()
    await db_session.execute(text("DELETE FROM public.outbox_event WHERE id=:id"), {"id": event_id})
    await db_session.commit()


async def test_worker_can_filter_email_jobs_while_processing_internal_reminders(db_session) -> None:
    reminder_id = await enqueue_outbox_event(
        db_session,
        event_type="notification.reminders_requested",
        idempotency_key="test:reminders:without-email",
        payload={"user_id": "00000000-0000-4000-8000-000000000001", "as_of": "2026-12-04"},
    )
    email_id = await enqueue_outbox_event(
        db_session,
        event_type="notification.email_requested",
        idempotency_key="test:email:without-transport",
        payload={"user_id": "00000000-0000-4000-8000-000000000001"},
    )
    await db_session.commit()
    assert reminder_id is not None and email_id is not None
    handled: list[str] = []

    async def process_reminder(session, event) -> None:
        handled.append(str(event.id))

    factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
    try:
        assert await run_outbox_once(
            factory,
            {"notification.reminders_requested": process_reminder},
            event_types={"notification.reminders_requested"},
        ) == (1, 0)
        states = (
            await db_session.execute(
                text(
                    "SELECT id,status,attempts FROM public.outbox_event "
                    "WHERE id=ANY(CAST(:ids AS uuid[]))"
                ),
                {"ids": [reminder_id, email_id]},
            )
        ).all()
        state_by_id = {row.id: (row.status, row.attempts) for row in states}
        assert handled == [str(reminder_id)]
        assert state_by_id[reminder_id] == ("PROCESSED", 1)
        assert state_by_id[email_id] == ("PENDING", 0)
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE id=ANY(CAST(:ids AS uuid[]))"),
            {"ids": [reminder_id, email_id]},
        )
        await db_session.commit()
