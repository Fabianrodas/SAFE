"""Due-date listing and auditable obligation reconciliation on profile changes."""

from datetime import UTC, date, datetime
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
    _login,
    _registration_payload,
)
from tests.integration.api.test_financial_drafts import _register_company


async def test_due_date_window_keeps_fiscal_periods_with_the_same_deadline(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    obligation_id = uuid4()
    code = f"DUE_WINDOW_{uuid4().hex[:12]}"
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            other_company_id, _ = await _register_company(db_session, client, other_email)
            await _login(client, email)
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion "
                    "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                    "VALUES (:id,:code,'Obligación de prueba','TRIBUTARIA','MENSUAL')"
                ),
                {"id": obligation_id, "code": code},
            )
            ids = []
            for period, period_end in (
                (date(2026, 11, 1), date(2026, 11, 30)),
                (date(2026, 12, 1), date(2026, 12, 31)),
            ):
                instance_id = await db_session.scalar(
                    text(
                        "INSERT INTO public.obligacion_empresa "
                        "(empresa_id,obligacion_id,periodo,periodo_hasta,"
                        "periodicidad_aplicada,fecha_limite,estado_calculo) "
                        "VALUES (:company,:obligation,:period,:period_end,"
                        "'MENSUAL','2026-12-10','LEGACY_SIN_VERSION') "
                        "RETURNING obligacion_empresa_id"
                    ),
                    {
                        "company": UUID(company_id),
                        "obligation": obligation_id,
                        "period": period,
                        "period_end": period_end,
                    },
                )
                ids.append(str(instance_id))
            await db_session.commit()

            params = {
                "fecha_limite_desde": "2026-12-01",
                "fecha_limite_hasta": "2026-12-31",
                "as_of": "2026-12-04",
            }
            listing = await client.get(f"/api/v1/companies/{company_id}/obligations", params=params)
            details = [
                await client.get(f"/api/v1/companies/{company_id}/obligations/{instance_id}")
                for instance_id in ids
            ]
            foreign_detail = await client.get(
                f"/api/v1/companies/{other_company_id}/obligations/{ids[0]}"
            )

        assert listing.status_code == 200, listing.text
        matches = [item for item in listing.json()["items"] if item["codigo"] == code]
        assert {item["periodo"] for item in matches} == {"2026-11-01", "2026-12-01"}
        assert {item["fecha_limite"] for item in matches} == {"2026-12-10"}
        assert [detail.status_code for detail in details] == [200, 200]
        assert [detail.json()["periodo"] for detail in details] == ["2026-11-01", "2026-12-01"]
        assert foreign_detail.status_code == 404
    finally:
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
            {"id": obligation_id},
        )
        await db_session.commit()


async def test_confirmed_profile_change_retires_only_future_pending_obligations(
    migrated_database: str,
    db_session: AsyncSession,
    monkeypatch,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    obligation_id = uuid4()
    rule_id = uuid4()
    code = f"PROFILE_RULE_{uuid4().hex[:12]}"
    monkeypatch.setattr(
        "app.modules.companies.registration._today_in_ecuador",
        lambda now=None: date(2026, 12, 4),
    )
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            natural_structure_id = await db_session.scalar(
                text(
                    "SELECT estructura_societaria_id FROM public.estructura_societaria "
                    "WHERE activo AND tipo_persona='NATURAL' ORDER BY codigo LIMIT 1"
                )
            )
            assert natural_structure_id is not None
            natural_payload = await _registration_payload(db_session)
            natural_payload.update(
                {
                    "tipo_persona": "NATURAL",
                    "estructura_societaria_id": str(natural_structure_id),
                    "numero_empleados": 0,
                }
            )
            registration = await client.post(
                "/api/v1/companies",
                json=natural_payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert registration.status_code == 201, registration.text
            company_id = registration.json()["id"]
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion "
                    "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                    "VALUES (:id,:code,'Obligación condicionada','TRIBUTARIA','MENSUAL')"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.regla_obligacion "
                    "(regla_obligacion_id,obligacion_id,nombre,requiere_contabilidad,"
                    "formula_fecha,formula_fecha_validada,prioridad,vigente_desde,"
                    "estado_publicacion) "
                    "VALUES (:id,:obligation,'Solo empresas obligadas a llevar contabilidad',true,"
                    "'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,10,'2026-01-01',"
                    "'PUBLICADA')"
                ),
                {"id": rule_id, "obligation": obligation_id},
            )
            instance_rows = (
                (date(2026, 10, 1), date(2026, 10, 31), "CUMPLIDA"),
                (date(2026, 11, 1), date(2026, 11, 30), "PENDIENTE"),
                (date(2026, 12, 1), date(2026, 12, 31), "PENDIENTE"),
            )
            for period, period_end, state in instance_rows:
                await db_session.execute(
                    text(
                        "INSERT INTO public.obligacion_empresa "
                        "(empresa_id,obligacion_id,regla_obligacion_id,periodo,periodo_hasta,"
                        "periodicidad_aplicada,fecha_limite,estado_calculo,estado,"
                        "fecha_cumplimiento,recordatorio_activo,recordatorio_at) "
                        "VALUES (:company,:obligation,:rule,:period,:period_end,'MENSUAL',"
                        "'2026-12-20','LEGACY_SIN_VERSION',:state,:completed_at,"
                        ":reminder_active,:reminder_at)"
                    ),
                    {
                        "company": UUID(company_id),
                        "obligation": obligation_id,
                        "rule": rule_id,
                        "period": period,
                        "period_end": period_end,
                        "state": state,
                        "completed_at": (
                            datetime(2026, 11, 4, tzinfo=UTC) if state == "CUMPLIDA" else None
                        ),
                        "reminder_active": state == "PENDIENTE",
                        "reminder_at": (
                            datetime(2026, 12, 15, tzinfo=UTC) if state == "PENDIENTE" else None
                        ),
                    },
                )
            await db_session.commit()

            change = {
                "lleva_contabilidad": False,
                "confirmar_datos_sensibles": True,
            }
            first = await client.patch(
                f"/api/v1/companies/{company_id}",
                json=change,
                headers={"X-CSRF-Token": csrf},
            )
            repeated = await client.patch(
                f"/api/v1/companies/{company_id}",
                json=change,
                headers={"X-CSRF-Token": csrf},
            )

        assert first.status_code == 200, first.text
        assert repeated.status_code == 200, repeated.text
        assert (
            await db_session.scalar(
                text("SELECT lleva_contabilidad FROM public.empresa WHERE empresa_id=:company"),
                {"company": UUID(company_id)},
            )
            is False
        )
        rule_state = (
            (
                await db_session.execute(
                    text(
                        "SELECT estado_publicacion,activo,requiere_contabilidad "
                        "FROM public.regla_obligacion WHERE regla_obligacion_id=:rule"
                    ),
                    {"rule": rule_id},
                )
            )
            .mappings()
            .one()
        )
        assert rule_state == {
            "estado_publicacion": "PUBLICADA",
            "activo": True,
            "requiere_contabilidad": True,
        }
        rows = (
            (
                await db_session.execute(
                    text(
                        "SELECT periodo,estado,retirada_perfil_en,motivo_retiro,"
                        "recordatorio_activo,recordatorio_at "
                        "FROM public.obligacion_empresa WHERE empresa_id=:company "
                        "AND obligacion_id=:obligation ORDER BY periodo"
                    ),
                    {"company": UUID(company_id), "obligation": obligation_id},
                )
            )
            .mappings()
            .all()
        )
        assert [(row["periodo"], row["estado"]) for row in rows] == [
            (date(2026, 10, 1), "CUMPLIDA"),
            (date(2026, 11, 1), "PENDIENTE"),
            (date(2026, 12, 1), "NO_APLICA"),
        ]
        assert rows[-1]["retirada_perfil_en"] == date(2026, 12, 4)
        assert rows[-1]["motivo_retiro"] == "PROFILE_MISMATCH"
        assert rows[-1]["recordatorio_activo"] is False
        assert rows[-1]["recordatorio_at"] is None
        assert rows[1]["recordatorio_activo"] is True
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.obligacion_empresa_revision "
                    "WHERE empresa_id=:company AND obligacion_empresa_id IN "
                    "(SELECT obligacion_empresa_id FROM public.obligacion_empresa "
                    "WHERE empresa_id=:company AND obligacion_id=:obligation)"
                ),
                {"company": UUID(company_id), "obligation": obligation_id},
            )
            == 1
        )
    finally:
        await _cleanup_registration(db_session, user_id, company_id)
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
            {"id": obligation_id},
        )
        await db_session.commit()
