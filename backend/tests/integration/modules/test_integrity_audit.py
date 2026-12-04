"""PROD-19: el auditor detecta violaciones sembradas y no modifica datos."""

from datetime import UTC, datetime, time, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.modules.admin.integrity import INVARIANTS, run_integrity_audit, summarize
from app.modules.notifications.outbox import enqueue_outbox_event
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)
from tests.integration.api.test_marketplace_payments import _prepared_paid_marketplace


def _by_code(findings) -> dict[str, list[str]]:
    return {finding.code: finding.sample_ids for finding in findings}


async def _audit(db_session: AsyncSession):
    factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
    async with factory() as session:
        return await run_integrity_audit(session)


def test_invariant_codes_are_unique_and_documented() -> None:
    codes = [invariant.code for invariant in INVARIANTS]
    assert len(codes) == len(set(codes)) >= 15
    assert all(invariant.description for invariant in INVARIANTS)


@pytest.mark.asyncio
async def test_detects_outbox_deletion_and_session_violations(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    event_id = await enqueue_outbox_event(
        db_session, event_type="audit.drill", idempotency_key=f"audit:{uuid4()}", payload={}
    )
    await db_session.execute(
        text("UPDATE public.outbox_event SET attempts=10 WHERE id=:id"), {"id": event_id}
    )
    deletion_id = await db_session.scalar(
        text(
            "INSERT INTO public.solicitud_eliminacion_cuenta "
            "(usuario_id,estado,resuelto_en,resuelto_por,nota_resolucion) "
            "VALUES (:u,'ATENDIDA',now(),:u,'Sembrado por el test') RETURNING solicitud_id"
        ),
        {"u": user_id},
    )
    await db_session.commit()
    try:
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
        # Se suspende "por fuera" sin revocar sesiones: justo lo que el auditor debe notar.
        await db_session.execute(
            text("UPDATE public.usuario SET estado='SUSPENDIDO' WHERE usuario_id=:id"),
            {"id": user_id},
        )
        await db_session.commit()
        session_id = await db_session.scalar(
            text("SELECT sesion_id FROM public.sesion_usuario WHERE usuario_id=:id"),
            {"id": user_id},
        )

        found = _by_code(await _audit(db_session))

        assert str(event_id) in found["OUTBOX_PENDING_OVER_ATTEMPTS"]
        assert str(deletion_id) in found["ACCOUNT_DELETION_ATTENDED_BUT_ACTIVE"]
        assert str(session_id) in found["SESSION_OPEN_FOR_DISABLED_ACCOUNT"]
        # Solo lectura: nada de lo sembrado cambió.
        assert (
            await db_session.scalar(
                text("SELECT status FROM public.outbox_event WHERE id=:id"), {"id": event_id}
            )
            == "PENDING"
        )
    finally:
        await db_session.execute(
            text("DELETE FROM public.outbox_event WHERE id=:id"), {"id": event_id}
        )
        await db_session.execute(
            text("DELETE FROM public.solicitud_eliminacion_cuenta WHERE usuario_id=:id"),
            {"id": user_id},
        )
        await db_session.commit()
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_detects_request_lifecycle_violations(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        broken_id = uuid4()
        await db_session.execute(
            text(
                "INSERT INTO public.solicitud_contacto "
                "(solicitud_contacto_id,empresa_id,colaborador_id,servicio_id,descripcion,estado) "
                "VALUES (:id,:company,:collaborator,:service,'Liberada sin fechas',"
                "'CONTACTO_LIBERADO')"
            ),
            {
                "id": broken_id,
                "company": UUID(str(fixture["company_id"])),
                "collaborator": fixture["professional_id"],
                "service": fixture["service_id"],
            },
        )
        await db_session.commit()

        findings = await _audit(db_session)
        found = _by_code(findings)

        assert str(broken_id) in found["REQ_RELEASE_TIMESTAMP_MISMATCH"]
        assert str(broken_id) in found["REQ_RESPONSE_WITHOUT_TIMESTAMP"]
        summary = summarize(findings)
        assert summary["invariants_checked"] == len(INVARIANTS)
        assert summary["errors"] >= 2


@pytest.mark.asyncio
async def test_detects_overlapping_paid_marketplace_requests_without_reassigning_them(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        company_id = UUID(str(fixture["company_id"]))
        collaborator_id = fixture["professional_id"]
        service_id = fixture["service_id"]
        start = datetime.combine(
            fixture["booking_date"], time(9), tzinfo=ZoneInfo("America/Guayaquil")
        ).astimezone(UTC)
        request_ids: list[UUID] = []
        payment_ids: list[UUID] = []
        for _ in range(2):
            request_id = await db_session.scalar(
                text(
                    "INSERT INTO public.solicitud_contacto "
                    "(empresa_id,colaborador_id,servicio_id,fecha_preferida,hora_preferida,"
                    "descripcion,estado,fecha_slot_inicio,fecha_slot_fin,monto_cotizado) "
                    "VALUES (:company,:collaborator,:service,:booking_date,'09:00',"
                    "'Solicitud histórica en conflicto','ENVIADA',:start,:end,67.25) "
                    "RETURNING solicitud_contacto_id"
                ),
                {
                    "company": company_id,
                    "collaborator": collaborator_id,
                    "service": service_id,
                    "booking_date": fixture["booking_date"],
                    "start": start,
                    "end": start + timedelta(minutes=60),
                },
            )
            payment_id = await db_session.scalar(
                text(
                    "INSERT INTO public.pago "
                    "(solicitud_contacto_id,tipo_pago,monto,moneda,proveedor,"
                    "referencia_transaccion,estado,fecha_confirmacion,comision_porcentaje,"
                    "comision,neto_profesional) "
                    "VALUES (:request,'CONTACTO_PROFESIONAL',67.25,'USD','SAFE_MOCK',"
                    ":reference,'APROBADO',clock_timestamp(),0,0,67.25) "
                    "RETURNING pago_id"
                ),
                {"request": request_id, "reference": f"audit-{uuid4().hex}"},
            )
            request_ids.append(request_id)
            payment_ids.append(payment_id)
        await db_session.commit()

        findings = _by_code(await _audit(db_session))

        assert set(map(str, request_ids)).issubset(findings["REQ_PAID_SLOT_CONFLICT"])
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=ANY(:ids) AND estado='ENVIADA'"
                ),
                {"ids": request_ids},
            )
            == 2
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.pago WHERE pago_id=ANY(:ids) AND estado='APROBADO'"
                ),
                {"ids": payment_ids},
            )
            == 2
        )
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.cita WHERE solicitud_contacto_id=ANY(:ids)"),
                {"ids": request_ids},
            )
            == 0
        )


@pytest.mark.asyncio
async def test_detects_active_collaborator_owned_by_inactive_account(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        collaborator_id = UUID(str(fixture["professional_id"]))
        await db_session.execute(
            text(
                "UPDATE public.usuario SET estado='INACTIVO' WHERE usuario_id="
                "(SELECT usuario_id FROM public.colaborador WHERE colaborador_id=:id)"
            ),
            {"id": collaborator_id},
        )
        await db_session.commit()

        findings = _by_code(await _audit(db_session))

        assert str(collaborator_id) in findings["COLLABORATOR_ACTIVE_WITH_INACTIVE_OWNER"]
