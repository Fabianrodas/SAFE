"""Guarantee at most one active default payment method per account."""

from collections.abc import Sequence

from alembic import op

revision: str = "0009_metodo_default_unique"
down_revision: str | None = "0008_subscription_plan_lifecycle"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """WITH ranked AS (
          SELECT metodo_pago_id,
                 row_number() OVER (
                   PARTITION BY usuario_id ORDER BY updated_at DESC, created_at DESC, metodo_pago_id
                 ) AS position
          FROM public.metodo_pago
          WHERE es_predeterminado AND estado='ACTIVO'
        )
        UPDATE public.metodo_pago AS method
        SET es_predeterminado=false
        FROM ranked
        WHERE method.metodo_pago_id=ranked.metodo_pago_id AND ranked.position>1"""
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_metodo_pago_active_default_per_user "
        "ON public.metodo_pago(usuario_id) WHERE es_predeterminado AND estado='ACTIVO'"
    )


def downgrade() -> None:
    op.execute("DROP INDEX uq_metodo_pago_active_default_per_user")
