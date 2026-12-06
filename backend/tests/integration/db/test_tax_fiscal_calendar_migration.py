"""Upgrade 0047/0048 must preserve legacy obligations and guard unsafe downgrade."""

from datetime import date
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import Settings, to_async_url, to_sync_url
from tests.conftest import alembic_config, api_client, reset_public_schema
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_financial_drafts import _register_company


async def test_tax_fiscal_calendar_upgrade_preserves_legacy_rows_and_safe_downgrade(
    test_database_url: str,
) -> None:
    config = alembic_config(test_database_url)
    reset_public_schema(test_database_url)
    command.upgrade(config, "0046_company_size_sales")

    engine = create_async_engine(to_async_url(test_database_url))
    factory = async_sessionmaker(engine, expire_on_commit=False)
    company_id: str | None = None
    obligation_id: UUID | None = None
    rule_id = uuid4()
    instance_id: UUID | None = None
    try:
        async with factory() as session:
            _, email = await create_company_user(session)
            settings = Settings(_env_file=None, database_url=test_database_url)
            async with api_client(settings) as client:
                company_id, _csrf = await _register_company(session, client, email)
            assert company_id is not None

            obligation_id = await session.scalar(
                text("SELECT obligacion_id FROM public.obligacion WHERE codigo='IVA_MENSUAL'")
            )
            assert obligation_id is not None
            await session.execute(
                text(
                    "INSERT INTO public.regla_obligacion "
                    "(regla_obligacion_id,obligacion_id,nombre,formula_fecha,"
                    "formula_fecha_validada,prioridad,vigente_desde) "
                    "VALUES (:id,:obligation,'Regla heredada de calendario',"
                    "'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,10,'2026-01-01')"
                ),
                {"id": rule_id, "obligation": obligation_id},
            )
            instance_id = await session.scalar(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(empresa_id,obligacion_id,regla_obligacion_id,periodo,fecha_limite,"
                    "estado,recordatorio_activo) "
                    "VALUES (:company,:obligation,:rule,'2026-09-01','2026-10-12',"
                    "'PENDIENTE',true) RETURNING obligacion_empresa_id"
                ),
                {
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "rule": rule_id,
                },
            )
            await session.commit()
        await engine.dispose()

        command.upgrade(config, "0047_tax_rule_review")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            rule = (
                connection.execute(
                    text(
                        "SELECT formula_fecha,formula_fecha_validada,estado_publicacion,"
                        "revision_aprobada FROM public.regla_obligacion "
                        "WHERE regla_obligacion_id=:id"
                    ),
                    {"id": rule_id},
                )
                .mappings()
                .one()
            )
            assert rule == {
                "formula_fecha": "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
                "formula_fecha_validada": True,
                "estado_publicacion": "PUBLICADA",
                "revision_aprobada": False,
            }

        command.upgrade(config, "0048_tax_fiscal_calendar")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            migrated = (
                connection.execute(
                    text(
                        "SELECT periodo,periodo_hasta,periodicidad_aplicada,fecha_limite,"
                        "estado_calculo,recordatorio_activo FROM public.obligacion_empresa "
                        "WHERE obligacion_empresa_id=:id"
                    ),
                    {"id": instance_id},
                )
                .mappings()
                .one()
            )
            assert migrated == {
                "periodo": date(2026, 9, 1),
                "periodo_hasta": date(2026, 9, 30),
                "periodicidad_aplicada": "MENSUAL",
                "fecha_limite": date(2026, 10, 12),
                "estado_calculo": "LEGACY_SIN_VERSION",
                "recordatorio_activo": True,
            }

        command.downgrade(config, "0047_tax_rule_review")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            preserved = (
                connection.execute(
                    text(
                        "SELECT periodo,fecha_limite,estado,recordatorio_activo "
                        "FROM public.obligacion_empresa WHERE obligacion_empresa_id=:id"
                    ),
                    {"id": instance_id},
                )
                .mappings()
                .one()
            )
            assert preserved == {
                "periodo": date(2026, 9, 1),
                "fecha_limite": date(2026, 10, 12),
                "estado": "PENDIENTE",
                "recordatorio_activo": True,
            }

        command.upgrade(config, "0048_tax_fiscal_calendar")
        command.upgrade(config, "head")
        with create_engine(to_sync_url(test_database_url)).begin() as connection:
            rimpe_obligation_id = connection.execute(
                text(
                    "SELECT obligacion_id FROM public.obligacion "
                    "WHERE codigo='IR_RIMPE_EMPRENDEDOR'"
                )
            ).scalar_one()
            connection.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(empresa_id,obligacion_id,periodo,periodo_hasta,periodicidad_aplicada,"
                    "fecha_limite,estado_calculo) VALUES (:company,:obligation,'2026-01-01',"
                    "'2026-12-31','ANUAL','2027-03-31','LEGACY_SIN_VERSION')"
                ),
                {"company": UUID(company_id), "obligation": rimpe_obligation_id},
            )

        command.downgrade(config, "0050_obligation_amount_trace")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            assert (
                connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
                == "0050_obligation_amount_trace"
            )
            assert (
                connection.execute(
                    text(
                        "SELECT COUNT(*) FROM information_schema.columns "
                        "WHERE table_schema='public' AND table_name='simulacion' "
                        "AND column_name IN ('parametros_snapshot','periodo_base_snapshot',"
                        "'version_base_snapshot')"
                    )
                ).scalar_one()
                == 0
            )
        calendar_revision = ScriptDirectory.from_config(config).get_revision(
            "0048_tax_fiscal_calendar"
        )
        assert calendar_revision is not None
        with (
            create_engine(to_sync_url(test_database_url)).connect() as connection,
            Operations.context(MigrationContext.configure(connection)),
            pytest.raises(RuntimeError, match="Cannot remove fiscal-calendar data"),
        ):
            calendar_revision.module.downgrade()
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            assert (
                connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
                == "0050_obligation_amount_trace"
            )
    finally:
        await engine.dispose()
        reset_public_schema(test_database_url)
        command.upgrade(config, "head")
