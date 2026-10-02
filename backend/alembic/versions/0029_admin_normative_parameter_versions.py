"""Allow non-overlapping dated versions of normative parameters."""

from collections.abc import Sequence

from alembic import op

revision: str = "0029_norm_param_versions"
down_revision: str | None = "0028_plan_sale_availability"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(
        "parametro_normativo_codigo_key",
        "parametro_normativo",
        schema="public",
        type_="unique",
    )
    op.execute(
        "ALTER TABLE public.parametro_normativo "
        "ADD CONSTRAINT ex_parametro_normativo_codigo_vigencia "
        "EXCLUDE USING gist (codigo WITH =, "
        "daterange(vigente_desde,vigente_hasta,'[]') WITH &&) WHERE (activo)"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.parametro_normativo "
        "GROUP BY codigo HAVING count(*) > 1) THEN "
        "RAISE EXCEPTION 'Cannot downgrade while normative parameter codes have versions'; "
        "END IF; END $$"
    )
    op.drop_constraint(
        "ex_parametro_normativo_codigo_vigencia",
        "parametro_normativo",
        schema="public",
        type_="exclude",
    )
    op.create_unique_constraint(
        "parametro_normativo_codigo_key", "parametro_normativo", ["codigo"], schema="public"
    )
