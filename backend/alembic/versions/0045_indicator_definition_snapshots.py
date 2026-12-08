"""Preserve the indicator definition used by each financial close."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0045_indicator_snapshots"
down_revision: str | None = "0044_calculation_status"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "resultado_indicador", sa.Column("factor_snapshot", sa.String(20)), schema="public"
    )
    op.add_column(
        "resultado_indicador", sa.Column("nombre_snapshot", sa.String(180)), schema="public"
    )
    op.add_column(
        "resultado_indicador", sa.Column("descripcion_snapshot", sa.Text()), schema="public"
    )
    op.add_column(
        "resultado_indicador", sa.Column("unidad_snapshot", sa.String(30)), schema="public"
    )
    op.add_column(
        "resultado_indicador",
        sa.Column("umbral_bueno_snapshot", sa.Numeric(18, 6)),
        schema="public",
    )
    op.add_column(
        "resultado_indicador",
        sa.Column("umbral_regular_snapshot", sa.Numeric(18, 6)),
        schema="public",
    )
    op.add_column(
        "resultado_indicador",
        sa.Column("mejor_si_mayor_snapshot", sa.Boolean()),
        schema="public",
    )
    op.add_column(
        "resultado_indicador",
        sa.Column(
            "metadata_snapshot_completa",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        schema="public",
    )
    op.create_check_constraint(
        "metadata_snapshot",
        "resultado_indicador",
        "NOT metadata_snapshot_completa OR ("
        "factor_snapshot IS NOT NULL AND nombre_snapshot IS NOT NULL AND "
        "formula_snapshot IS NOT NULL AND magnitudes_snapshot IS NOT NULL AND "
        "((umbral_bueno_snapshot IS NULL AND umbral_regular_snapshot IS NULL "
        "AND mejor_si_mayor_snapshot IS NULL) OR "
        "(umbral_bueno_snapshot IS NOT NULL AND umbral_regular_snapshot IS NOT NULL "
        "AND mejor_si_mayor_snapshot IS NOT NULL)))",
        schema="public",
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "resultado_indicador",
        "num_nonnulls(factor_snapshot, nombre_snapshot, descripcion_snapshot, unidad_snapshot) > 0",
    )
    op.drop_constraint(
        "metadata_snapshot",
        "resultado_indicador",
        schema="public",
        type_="check",
    )
    for column in (
        "metadata_snapshot_completa",
        "mejor_si_mayor_snapshot",
        "umbral_regular_snapshot",
        "umbral_bueno_snapshot",
        "unidad_snapshot",
        "descripcion_snapshot",
        "nombre_snapshot",
        "factor_snapshot",
    ):
        op.drop_column("resultado_indicador", column, schema="public")
