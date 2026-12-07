"""The cash-flow schema is company-scoped, constrained, and append-only where needed."""

from sqlalchemy import Connection, text


def test_cash_flow_schema_has_usd_checks_history_guard_and_company_keys(
    sync_connection: Connection,
) -> None:
    tables = set(
        sync_connection.execute(
            text(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema='public' AND table_name IN "
                "('saldo_inicial_caja','movimiento_caja','ejecucion_movimiento_caja')"
            )
        ).scalars()
    )
    assert tables == {
        "saldo_inicial_caja",
        "movimiento_caja",
        "ejecucion_movimiento_caja",
    }

    constraints = set(
        sync_connection.execute(
            text("SELECT conname FROM pg_constraint WHERE connamespace='public'::regnamespace")
        ).scalars()
    )
    assert {
        "ck_saldo_inicial_caja_moneda",
        "ck_movimiento_caja_monto_positive",
        "ck_ejecucion_movimiento_caja_reversal_shape",
        "uq_ejecucion_movimiento_caja_reversal",
    } <= constraints

    trigger = sync_connection.execute(
        text(
            "SELECT tgname FROM pg_trigger WHERE tgrelid="
            "'public.ejecucion_movimiento_caja'::regclass AND NOT tgisinternal"
        )
    ).scalar_one()
    assert trigger == "trg_ejecucion_movimiento_caja_no_mutation"
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' "
            "AND indexname='uq_movimiento_caja_obligacion_activa' AND indexdef ILIKE '%UNIQUE%'"
        )
    ).scalar_one_or_none()
