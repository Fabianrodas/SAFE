"""Rule-review migration must preserve legacy rules and guard review data."""

from datetime import date
from uuid import uuid4

import pytest
from alembic import command
from sqlalchemy import create_engine, text

from app.core.config import to_sync_url
from tests.conftest import alembic_config, reset_public_schema


def test_tax_rule_review_migration_preserves_legacy_rule_and_guards_downgrade(
    test_database_url: str,
) -> None:
    config = alembic_config(test_database_url)
    reset_public_schema(test_database_url)
    command.upgrade(config, "0046_company_size_sales")
    rule_id = uuid4()

    try:
        with create_engine(to_sync_url(test_database_url)).begin() as connection:
            obligation_id = connection.execute(
                text("SELECT obligacion_id FROM public.obligacion WHERE codigo='IVA_MENSUAL'")
            ).scalar_one()
            connection.execute(
                text(
                    "INSERT INTO public.regla_obligacion "
                    "(regla_obligacion_id,obligacion_id,nombre,requiere_contabilidad,"
                    "formula_fecha,formula_fecha_validada,formula_monto,formula_monto_validada,"
                    "prioridad,vigente_desde) VALUES (:id,:obligation,'Regla heredada',true,"
                    "'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,"
                    "'${VENTAS_NETAS} * 0.15',true,10,'2026-01-01')"
                ),
                {"id": rule_id, "obligation": obligation_id},
            )

        command.upgrade(config, "0047_tax_rule_review")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            migrated = (
                connection.execute(
                    text(
                        "SELECT requiere_contabilidad,formula_fecha,formula_fecha_validada,"
                        "formula_monto,formula_monto_validada,estado_publicacion,revision_aprobada,"
                        "requiere_agente_retencion FROM public.regla_obligacion "
                        "WHERE regla_obligacion_id=:id"
                    ),
                    {"id": rule_id},
                )
                .mappings()
                .one()
            )
            assert migrated == {
                "requiere_contabilidad": True,
                "formula_fecha": "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
                "formula_fecha_validada": True,
                "formula_monto": "${VENTAS_NETAS} * 0.15",
                "formula_monto_validada": True,
                "estado_publicacion": "PUBLICADA",
                "revision_aprobada": False,
                "requiere_agente_retencion": None,
            }

        command.downgrade(config, "0046_company_size_sales")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            preserved = (
                connection.execute(
                    text(
                        "SELECT requiere_contabilidad,formula_fecha,formula_fecha_validada,"
                        "formula_monto,formula_monto_validada,vigente_desde,vigente_hasta "
                        "FROM public.regla_obligacion WHERE regla_obligacion_id=:id"
                    ),
                    {"id": rule_id},
                )
                .mappings()
                .one()
            )
            assert preserved == {
                "requiere_contabilidad": True,
                "formula_fecha": "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
                "formula_fecha_validada": True,
                "formula_monto": "${VENTAS_NETAS} * 0.15",
                "formula_monto_validada": True,
                "vigente_desde": date(2026, 1, 1),
                "vigente_hasta": None,
            }

        command.upgrade(config, "0047_tax_rule_review")
        with create_engine(to_sync_url(test_database_url)).begin() as connection:
            connection.execute(
                text(
                    "UPDATE public.regla_obligacion SET estado_publicacion='EN_REVISION' "
                    "WHERE regla_obligacion_id=:id"
                ),
                {"id": rule_id},
            )

        with pytest.raises(RuntimeError, match="Cannot remove normative rule workflow data"):
            command.downgrade(config, "0046_company_size_sales")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one() == ("0047_tax_rule_review")
    finally:
        reset_public_schema(test_database_url)
        command.upgrade(config, "head")
