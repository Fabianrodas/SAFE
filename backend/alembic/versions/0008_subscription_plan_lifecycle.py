"""Persist scheduled plan changes for the subscription lifecycle."""

from collections.abc import Sequence

from alembic import op

revision: str = "0008_subscription_plan_lifecycle"
down_revision: str | None = "0007_plan_catalog_entitlements"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.suscripcion ADD COLUMN proximo_plan_id uuid "
        "REFERENCES public.plan(plan_id) ON UPDATE CASCADE ON DELETE RESTRICT"
    )
    op.execute("ALTER TABLE public.suscripcion ADD COLUMN cambio_plan_efectivo_en date")
    op.execute(
        "ALTER TABLE public.suscripcion ADD CONSTRAINT ck_suscripcion_cambio_plan "
        "CHECK ((proximo_plan_id IS NULL) = (cambio_plan_efectivo_en IS NULL))"
    )


def downgrade() -> None:
    op.execute(
        """DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM public.suscripcion WHERE proximo_plan_id IS NOT NULL)
        THEN RAISE EXCEPTION 'Cannot discard scheduled subscription plan changes'; END IF;
        END $$"""
    )
    op.execute("ALTER TABLE public.suscripcion DROP CONSTRAINT ck_suscripcion_cambio_plan")
    op.execute("ALTER TABLE public.suscripcion DROP COLUMN cambio_plan_efectivo_en")
    op.execute("ALTER TABLE public.suscripcion DROP COLUMN proximo_plan_id")
