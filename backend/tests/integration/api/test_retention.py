"""La purga diaria borra solo lo vencido y conserva lo reciente y los eventos DEAD."""

from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.retention import purge_expired_records

_OUTBOX = text(
    "INSERT INTO public.outbox_event "
    "(id,event_type,idempotency_key,payload,occurred_at,available_at,processed_at,status) "
    "VALUES (:id,'x',:key,'{}',now(),now(),now() - make_interval(days => :age),:status)"
)
_LOG = text(
    "INSERT INTO public.log_sistema (accion,modulo,created_at) "
    "VALUES ('RETENTION_TEST','test',now() - make_interval(days => :age)) RETURNING log_id"
)


async def test_purge_removes_only_expired_rows(
    migrated_database: str, db_session: AsyncSession
) -> None:
    ids = {name: uuid4() for name in ("old", "recent", "dead")}
    for name, age, status in (
        ("old", 45, "PROCESSED"),
        ("recent", 2, "PROCESSED"),
        ("dead", 45, "DEAD"),
    ):
        await db_session.execute(
            _OUTBOX,
            {"id": ids[name], "key": f"retention:{ids[name]}", "age": age, "status": status},
        )
    old_log = await db_session.scalar(_LOG, {"age": 120})
    recent_log = await db_session.scalar(_LOG, {"age": 1})
    await db_session.commit()

    deleted = await purge_expired_records(db_session)
    await db_session.commit()

    remaining = set(
        (
            await db_session.execute(
                text("SELECT id FROM public.outbox_event WHERE id = ANY(:ids)"),
                {"ids": list(ids.values())},
            )
        ).scalars()
    )
    assert remaining == {ids["recent"], ids["dead"]}
    logs = set(
        (
            await db_session.execute(
                text("SELECT log_id FROM public.log_sistema WHERE log_id = ANY(:ids)"),
                {"ids": [old_log, recent_log]},
            )
        ).scalars()
    )
    assert logs == {recent_log}
    assert deleted["outbox_event"] >= 1 and deleted["log_sistema"] >= 1
    assert set(deleted) == {"outbox_event", "sesion_usuario", "token_usuario", "log_sistema"}
