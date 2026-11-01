"""ADM-S4-06 dated parameter migration invariants."""

import pytest
from alembic import command
from sqlalchemy import Connection, text

from tests.conftest import alembic_config


def test_normative_parameter_versions_reject_overlap_and_downgrade_data_loss(
    migrated_database: str, sync_connection: Connection
) -> None:
    duplicate_one = sync_connection.execute(
        text(
            "INSERT INTO public.parametro_normativo "
            "(codigo,nombre,categoria,tipo_valor,valor,vigente_desde,vigente_hasta) "
            "VALUES ('ROADMAP_VERSION','Parametro uno','TRIBUTARIO','NUMERO','1',"
            "CURRENT_DATE+1,CURRENT_DATE+4) RETURNING parametro_normativo_id"
        )
    ).scalar_one()
    sync_connection.execute(
        text(
            "INSERT INTO public.parametro_normativo "
            "(codigo,nombre,categoria,tipo_valor,valor,vigente_desde,vigente_hasta) "
            "VALUES ('ROADMAP_VERSION','Parametro dos','TRIBUTARIO','NUMERO','2',"
            "CURRENT_DATE+5,CURRENT_DATE+9)"
        )
    )
    sync_connection.commit()
    try:
        try:
            sync_connection.execute(
                text(
                    "INSERT INTO public.parametro_normativo "
                    "(codigo,nombre,categoria,tipo_valor,valor,vigente_desde,vigente_hasta) "
                    "VALUES ('ROADMAP_VERSION','Solapado','TRIBUTARIO','NUMERO','3',"
                    "CURRENT_DATE+4,CURRENT_DATE+8)"
                )
            )
            raise AssertionError("se acepto un rango vigente solapado")
        except Exception as exc:
            assert "exclusion" in str(exc).lower() or "excl" in str(exc).lower()
            sync_connection.rollback()

        config = alembic_config(migrated_database)
        try:
            command.downgrade(config, "0028_plan_sale_availability")
        except Exception as exc:
            message = str(exc).lower()
            assert "version" in message or "duplic" in message
        else:
            raise AssertionError("downgrade debio proteger codigos duplicados")
        assert (
            sync_connection.execute(
                text(
                    "SELECT count(*) FROM public.parametro_normativo WHERE codigo='ROADMAP_VERSION'"
                )
            ).scalar_one()
            == 2
        )
    finally:
        sync_connection.rollback()
        sync_connection.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": duplicate_one},
        )
        sync_connection.execute(
            text("DELETE FROM public.parametro_normativo WHERE codigo='ROADMAP_VERSION'")
        )
        sync_connection.commit()
        command.upgrade(alembic_config(migrated_database), "head")
        assert (
            sync_connection.scalar(
                text(
                    "SELECT count(*) FROM pg_indexes WHERE schemaname='public' "
                    "AND indexname='idx_solicitud_colaborador_fecha_respuesta'"
                )
            )
            == 1
        )


def test_normative_parameter_versions_migration_supports_clean_downgrade_and_upgrade(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    command.downgrade(config, "0028_plan_sale_availability")
    unique_constraint = sync_connection.scalar(
        text(
            "SELECT count(*) FROM pg_constraint WHERE conrelid="
            "'public.parametro_normativo'::regclass "
            "AND conname='parametro_normativo_codigo_key' AND contype='u'"
        )
    )
    exclusion_constraint = sync_connection.scalar(
        text(
            "SELECT count(*) FROM pg_constraint WHERE conrelid="
            "'public.parametro_normativo'::regclass "
            "AND conname='ex_parametro_normativo_codigo_vigencia'"
        )
    )
    assert unique_constraint == 1
    assert exclusion_constraint == 0

    command.upgrade(config, "head")
    assert (
        sync_connection.scalar(
            text(
                "SELECT count(*) FROM pg_constraint WHERE conrelid="
                "'public.parametro_normativo'::regclass "
                "AND conname='ex_parametro_normativo_codigo_vigencia'"
            )
        )
        == 1
    )


def test_response_window_migration_rejects_valid_index_name_collision(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    sync_connection.rollback()
    command.downgrade(config, "0031_admin_ops_audit_indexes")
    sync_connection.exec_driver_sql(
        "CREATE INDEX idx_solicitud_colaborador_fecha_respuesta "
        "ON public.solicitud_contacto (created_at)"
    )
    sync_connection.commit()

    try:
        with pytest.raises(RuntimeError, match="definición incompatible"):
            command.upgrade(config, "head")
    finally:
        sync_connection.rollback()
        sync_connection.exec_driver_sql(
            "DROP INDEX IF EXISTS public.idx_solicitud_colaborador_fecha_respuesta"
        )
        sync_connection.commit()
        command.upgrade(config, "head")
