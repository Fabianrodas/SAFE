"""Resúmenes de correo diarios, semanales y mensuales (antes solo se enviaba lo inmediato)."""

from datetime import UTC, date, datetime, time
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.notifications.digests import deliver_digest, digest_windows, enqueue_digest_jobs
from app.modules.notifications.outbox import OutboxEvent
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_collaborator_profile import _cleanup as _cleanup_profile
from tests.integration.api.test_collaborator_profile import _create_identity
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import _register_company

MONDAY = date(2026, 11, 2)
FIRST = date(2026, 12, 1)


class CapturingAdapter:
    def __init__(self) -> None:
        self.sent: list[dict[str, str]] = []

    async def send_notification_once(
        self, *, email: str, title: str, message: str, idempotency_key: str
    ) -> None:
        self.sent.append(
            {"email": email, "title": title, "message": message, "key": idempotency_key}
        )


def test_each_frequency_is_due_on_its_day_and_covers_the_previous_period() -> None:
    tuesday = date(2026, 11, 3)
    assert digest_windows(tuesday) == {"DIARIA": (date(2026, 11, 2), tuesday)}
    assert digest_windows(MONDAY) == {
        "DIARIA": (date(2026, 11, 1), MONDAY),
        "SEMANAL": (date(2026, 10, 26), MONDAY),
    }
    assert digest_windows(FIRST)["MENSUAL"] == (date(2026, 11, 1), FIRST)
    assert "SEMANAL" not in digest_windows(FIRST)  # 1 dic 2026 es martes


def _at(day: date, hour: int) -> datetime:
    return datetime.combine(day, time(hour), tzinfo=UTC)


async def _event(session: AsyncSession, key_prefix: str) -> OutboxEvent:
    row = (
        (
            await session.execute(
                text(
                    "SELECT id,event_type,idempotency_key,payload,attempts "
                    "FROM public.outbox_event "
                    "WHERE idempotency_key LIKE :prefix"
                ),
                {"prefix": f"{key_prefix}%"},
            )
        )
        .mappings()
        .one()
    )
    return OutboxEvent(**row)


@pytest.mark.asyncio
async def test_collaborator_daily_digest_lists_only_that_day_and_is_idempotent(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    collaborator = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"), {"id": user_id}
    )
    await db_session.execute(
        text(
            "INSERT INTO public.preferencia_notificacion_colaborador "
            "(colaborador_id,categoria,correo_activo,frecuencia) "
            "VALUES (:c,'NEW_REQUEST',true,'DIARIA')"
        ),
        {"c": collaborator},
    )
    yesterday = date(2026, 11, 2)
    for title, moment in (
        ("Solicitud A", _at(yesterday, 9)),
        ("Solicitud B", _at(yesterday, 18)),
        ("Fuera del periodo", _at(date(2026, 11, 1), 12)),
    ):
        await db_session.execute(
            text(
                "INSERT INTO public.notificacion_colaborador "
                "(colaborador_id,tipo,titulo,mensaje,created_at) "
                "VALUES (:c,'NEW_REQUEST',:t,'Detalle',:at)"
            ),
            {"c": collaborator, "t": title, "at": moment},
        )
    await db_session.commit()
    adapter = CapturingAdapter()
    try:
        for _ in range(2):
            await enqueue_digest_jobs(db_session, date(2026, 11, 3))
            await db_session.commit()
        prefix = f"digest:COLABORADOR:{collaborator}:NEW_REQUEST:DIARIA:"
        count = await db_session.scalar(
            text("SELECT count(*) FROM public.outbox_event WHERE idempotency_key LIKE :p"),
            {"p": f"{prefix}%"},
        )
        assert count == 1
        await deliver_digest(db_session, await _event(db_session, prefix), adapter)
        assert len(adapter.sent) == 1
        mail = adapter.sent[0]
        assert mail["email"] == email
        assert "diario" in mail["title"].lower()
        assert "Solicitud A" in mail["message"] and "Solicitud B" in mail["message"]
        assert "Fuera del periodo" not in mail["message"]

        # Si la persona cambió a inmediata antes del envío, el resumen no sale.
        await db_session.execute(
            text(
                "UPDATE public.preferencia_notificacion_colaborador "
                "SET frecuencia='INMEDIATA' WHERE colaborador_id=:c"
            ),
            {"c": collaborator},
        )
        await db_session.commit()
        await deliver_digest(db_session, await _event(db_session, prefix), adapter)
        assert len(adapter.sent) == 1
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE idempotency_key LIKE 'digest:%'")
        )
        await db_session.execute(
            text("DELETE FROM public.notificacion_colaborador WHERE colaborador_id=:c"),
            {"c": collaborator},
        )
        await db_session.execute(
            text("DELETE FROM public.preferencia_notificacion_colaborador WHERE colaborador_id=:c"),
            {"c": collaborator},
        )
        await db_session.commit()
        await _cleanup_profile(
            db_session,
            user_ids=[user_id],
            application_ids=[application_id] if application_id else [],
        )


@pytest.mark.asyncio
async def test_company_weekly_digest_on_monday_and_nothing_when_empty(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    company_id: str | None = None
    adapter = CapturingAdapter()
    try:
        async with api_client(Settings(_env_file=None, database_url=migrated_database)) as client:
            company_id, _ = await _register_company(db_session, client, email)
        await db_session.execute(
            text(
                "INSERT INTO public.preferencia_usuario "
                "(usuario_id,notificaciones_correo,frecuencia_resumen) "
                "VALUES (:u,true,'SEMANAL') ON CONFLICT (usuario_id) DO UPDATE "
                "SET notificaciones_correo=true,frecuencia_resumen='SEMANAL'"
            ),
            {"u": user_id},
        )
        await db_session.commit()

        await enqueue_digest_jobs(db_session, date(2026, 11, 3))  # martes: no toca semanal
        await db_session.commit()
        prefix = f"digest:EMPRESA:{user_id}:SEMANAL:"
        none = await db_session.scalar(
            text("SELECT count(*) FROM public.outbox_event WHERE idempotency_key LIKE :p"),
            {"p": f"{prefix}%"},
        )
        assert none == 0

        await enqueue_digest_jobs(db_session, MONDAY)
        await db_session.commit()
        event = await _event(db_session, prefix)
        await deliver_digest(db_session, event, adapter)
        assert adapter.sent == []  # sin notificaciones en la semana: no se envía nada

        await db_session.execute(
            text(
                "INSERT INTO public.notificacion_empresa "
                "(empresa_id,destinatario_usuario_id,tipo,titulo,mensaje,created_at) "
                "VALUES (:e,:u,'OBLIGACION','Vence el IVA','Detalle',:at)"
            ),
            {"e": UUID(company_id), "u": user_id, "at": _at(date(2026, 10, 28), 10)},
        )
        await db_session.commit()
        await deliver_digest(db_session, event, adapter)
        assert len(adapter.sent) == 1
        assert "semanal" in adapter.sent[0]["title"].lower()
        assert "Vence el IVA" in adapter.sent[0]["message"]
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE idempotency_key LIKE 'digest:%'")
        )
        if company_id:
            await db_session.execute(
                text("DELETE FROM public.notificacion_empresa WHERE empresa_id=:e"),
                {"e": UUID(company_id)},
            )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)
