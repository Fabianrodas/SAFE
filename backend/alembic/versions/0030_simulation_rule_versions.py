"""Track rule revisions in scenario definitions and immutable simulation results."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import Column, Integer, text

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0030_simulation_rule_versions"
down_revision: str | None = "0029_norm_param_versions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "resultado_escenario",
        Column("version_formula", Integer(), server_default=text("1"), nullable=False),
        schema="public",
    )
    op.add_column(
        "resultado_simulacion",
        Column("version_formula_snapshot", Integer(), server_default=text("1"), nullable=False),
        schema="public",
    )
    op.create_check_constraint(
        "ck_resultado_escenario_version_formula_positive",
        "resultado_escenario",
        "version_formula > 0",
        schema="public",
    )
    op.create_check_constraint(
        "ck_resultado_simulacion_version_formula_snapshot_positive",
        "resultado_simulacion",
        "version_formula_snapshot > 0",
        schema="public",
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "resultado_simulacion",
        "version_formula_snapshot <> 1",
    )
    refuse_downgrade_if(
        "resultado_escenario",
        "version_formula <> 1",
    )
    op.drop_constraint(
        "ck_resultado_simulacion_version_formula_snapshot_positive",
        "resultado_simulacion",
        schema="public",
        type_="check",
    )
    op.drop_constraint(
        "ck_resultado_escenario_version_formula_positive",
        "resultado_escenario",
        schema="public",
        type_="check",
    )
    op.drop_column("resultado_simulacion", "version_formula_snapshot", schema="public")
    op.drop_column("resultado_escenario", "version_formula", schema="public")
