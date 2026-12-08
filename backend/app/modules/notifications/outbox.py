"""PostgreSQL-backed outbox primitives for durable, retryable side effects."""

import json
import logging
from collections.abc import Awaitable, Callable, Collection
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import Text, bindparam, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

logger = logging.getLogger(__name__)

_ENQUEUE = text(
    "INSERT INTO public.outbox_event "
    "(id,event_type,idempotency_key,payload,occurred_at,available_at,status,attempts) "
    "VALUES (:id,:event_type,:idempotency_key,CAST(:payload AS jsonb),:now,:now,'PENDING',0) "
    "ON CONFLICT (idempotency_key) DO NOTHING RETURNING id"
)
_CLAIM = text(
    "WITH candidates AS ("
    " SELECT id FROM public.outbox_event WHERE status='PENDING' AND available_at<=:now "
    " AND (CAST(:event_types AS text[]) IS NULL "
    "OR event_type=ANY(CAST(:event_types AS text[]))) "
    " AND (locked_at IS NULL OR locked_at<statement_timestamp() "
    "-make_interval(secs => :lease_seconds)) "
    " ORDER BY available_at,occurred_at,id FOR UPDATE SKIP LOCKED LIMIT :limit"
    ") UPDATE public.outbox_event event SET locked_at=statement_timestamp(),"
    "attempts=event.attempts+1 "
    "FROM candidates WHERE event.id=candidates.id "
    "RETURNING event.id,event.event_type,event.idempotency_key,event.payload,event.attempts,"
    "event.locked_at AS claimed_at,"
    "event.locked_at+make_interval(secs => :lease_seconds) AS claim_deadline"
).bindparams(bindparam("event_types", type_=ARRAY(Text)))
_COMPLETE = text(
    "UPDATE public.outbox_event SET status='PROCESSED',processed_at=:now,locked_at=NULL,"
    "last_error_code=NULL "
    "WHERE id=:id AND status='PENDING' AND locked_at=:claimed_at"
    " AND clock_timestamp()<=:claim_deadline"
)
_FAIL = text(
    "UPDATE public.outbox_event SET status=:status,available_at=:available_at,"
    "last_error_code=:error_code,locked_at=NULL "
    "WHERE id=:id AND status='PENDING' AND locked_at=:claimed_at"
    " AND clock_timestamp()<=:claim_deadline"
)


@dataclass(frozen=True)
class OutboxEvent:
    id: UUID
    event_type: str
    idempotency_key: str
    payload: dict[str, Any]
    attempts: int
    # Token de reclamación: si el lease vence y otro worker la reclama, este valor cambia y
    # el worker anterior ya no puede completar ni reprogramar el evento.
    claimed_at: datetime | None = None
    claim_deadline: datetime | None = None


OutboxHandler = Callable[[AsyncSession, OutboxEvent], Awaitable[None]]


async def enqueue_outbox_event(
    session: AsyncSession,
    *,
    event_type: str,
    idempotency_key: str,
    payload: dict[str, Any],
) -> UUID | None:
    """Insert in the caller's transaction; duplicate idempotency keys are no-ops."""
    event_id = uuid4()
    inserted = (
        await session.execute(
            _ENQUEUE,
            {
                "id": event_id,
                "event_type": event_type,
                "idempotency_key": idempotency_key,
                "payload": json.dumps(payload, separators=(",", ":")),
                "now": datetime.now(UTC),
            },
        )
    ).scalar_one_or_none()
    return inserted


async def claim_outbox_events(
    session: AsyncSession,
    *,
    limit: int = 25,
    lease_seconds: int = 300,
    event_types: Collection[str] | None = None,
) -> list[OutboxEvent]:
    """Claim due events with SKIP LOCKED and a lease recoverable after a crash."""
    now = datetime.now(UTC)
    rows = (
        await session.execute(
            _CLAIM,
            {
                "now": now,
                "lease_seconds": lease_seconds,
                "limit": max(1, min(limit, 100)),
                "event_types": sorted(event_types) if event_types is not None else None,
            },
        )
    ).mappings()
    return [
        OutboxEvent(
            id=row["id"],
            event_type=row["event_type"],
            idempotency_key=row["idempotency_key"],
            payload=row["payload"],
            attempts=row["attempts"],
            claimed_at=row["claimed_at"],
            claim_deadline=row["claim_deadline"],
        )
        for row in rows
    ]


async def complete_outbox_event(session: AsyncSession, event: OutboxEvent) -> bool:
    """Completa solo si la reclamación sigue siendo de este worker."""
    result = await session.execute(
        _COMPLETE,
        {
            "id": event.id,
            "now": datetime.now(UTC),
            "claimed_at": event.claimed_at,
            "claim_deadline": event.claim_deadline,
        },
    )
    return bool(getattr(result, "rowcount", 0))


async def retry_outbox_event(
    session: AsyncSession,
    event: OutboxEvent,
    *,
    error_code: str,
    max_attempts: int = 10,
) -> None:
    """Schedule capped exponential retry and retain only a stable error code."""
    delay_seconds = min(3600, 2 ** min(event.attempts, 11))
    status = "DEAD" if event.attempts >= max_attempts else "PENDING"
    await session.execute(
        _FAIL,
        {
            "id": event.id,
            "status": status,
            "available_at": datetime.now(UTC).replace(microsecond=0)
            + timedelta(seconds=delay_seconds),
            "error_code": error_code[:80],
            "claimed_at": event.claimed_at,
            "claim_deadline": event.claim_deadline,
        },
    )


async def _process_one(
    session_factory: async_sessionmaker[AsyncSession],
    event: OutboxEvent,
    handlers: dict[str, OutboxHandler],
) -> bool:
    handler = handlers.get(event.event_type)
    if handler is None:
        async with session_factory() as session:
            await retry_outbox_event(session, event, error_code="HANDLER_NOT_FOUND")
            await session.commit()
        return False

    try:
        async with session_factory() as session:
            await handler(session, event)
            if not await complete_outbox_event(session, event):
                # La reclamación venció o el evento pasó a otro worker.
                await session.rollback()
                logger.warning(
                    "Se perdió la reclamación de un evento de outbox.",
                    extra={
                        "event": "outbox_claim_lost",
                        "context": {"event_type": event.event_type},
                    },
                )
                return False
            await session.commit()
        return True
    except Exception:
        logger.warning(
            "Falló un handler de outbox; se programará reintento.",
            extra={
                "event": "outbox_handler_failed",
                "context": {"event_type": event.event_type},
            },
        )
        async with session_factory() as session:
            await retry_outbox_event(session, event, error_code="HANDLER_FAILED")
            await session.commit()
        return False


async def run_outbox_once(
    session_factory: async_sessionmaker[AsyncSession],
    handlers: dict[str, OutboxHandler],
    *,
    limit: int = 25,
    event_types: Collection[str] | None = None,
) -> tuple[int, int]:
    """Claim a bounded batch; expired leases recover work after process crashes."""
    async with session_factory() as session:
        events = await claim_outbox_events(session, limit=limit, event_types=event_types)
        await session.commit()

    succeeded = 0
    failed = 0
    for event in events:
        if await _process_one(session_factory, event, handlers):
            succeeded += 1
        else:
            failed += 1
    if succeeded or failed:
        logger.info(
            "Procesamiento de outbox completado.",
            extra={
                "event": "outbox_batch_completed",
                "context": {"succeeded": succeeded, "failed": failed},
            },
        )
    return succeeded, failed
