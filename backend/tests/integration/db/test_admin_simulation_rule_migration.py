"""Scenario rule revisions remain attached to immutable simulation history."""

from alembic import command
from sqlalchemy import Connection, text

from tests.conftest import alembic_config


def test_scenario_rule_revision_columns_exist_and_are_server_initialized(
    migrated_database: str, sync_connection: Connection
) -> None:
    columns = sync_connection.execute(
        text(
            "SELECT table_name,column_name,is_nullable,column_default "
            "FROM information_schema.columns WHERE table_schema='public' AND "
            "(table_name,column_name) IN "
            "(('resultado_escenario','version_formula'),"
            "('resultado_simulacion','version_formula_snapshot'))"
        )
    ).mappings()
    by_name = {str(row["column_name"]): row for row in columns}

    assert set(by_name) == {"version_formula", "version_formula_snapshot"}
    assert by_name["version_formula"]["is_nullable"] == "NO"
    assert by_name["version_formula_snapshot"]["is_nullable"] == "NO"
    assert "1" in str(by_name["version_formula"]["column_default"])
    assert "1" in str(by_name["version_formula_snapshot"]["column_default"])


def test_scenario_rule_revision_migration_downgrades_and_upgrades_cleanly(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    command.downgrade(config, "0029_norm_param_versions")
    sync_connection.rollback()
    assert (
        sync_connection.execute(
            text(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
                "AND (table_name,column_name) IN "
                "(('resultado_escenario','version_formula'),"
                "('resultado_simulacion','version_formula_snapshot'))"
            )
        ).scalar_one()
        == 0
    )

    command.upgrade(config, "head")
    sync_connection.rollback()
    assert (
        sync_connection.execute(
            text(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
                "AND (table_name,column_name) IN "
                "(('resultado_escenario','version_formula'),"
                "('resultado_simulacion','version_formula_snapshot'))"
            )
        ).scalar_one()
        == 2
    )
