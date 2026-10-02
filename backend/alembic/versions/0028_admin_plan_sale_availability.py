"""Separate plan entitlements from availability for new sales."""

from collections.abc import Sequence

from alembic import op

revision: str = "0028_plan_sale_availability"
down_revision: str | None = "0027_admin_step_up"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.plan ADD COLUMN disponible_venta boolean NOT NULL DEFAULT true"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.plan WHERE activo AND NOT disponible_venta) THEN "
        "RAISE EXCEPTION 'Cannot downgrade while active plans are hidden'; "
        "END IF; END $$"
    )
    op.execute("ALTER TABLE public.plan DROP COLUMN disponible_venta")
