"""Allow the SAFE_MOCK event journal to record simulated refunds."""

from collections.abc import Sequence

from alembic import op

revision: str = "0025_mock_payment_refunds"
down_revision: str | None = "0024_collaborator_availability"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.evento_pago_mock "
        "DROP CONSTRAINT evento_pago_mock_tipo_evento_check, "
        "ADD CONSTRAINT ck_evento_pago_mock_tipo_evento CHECK "
        "(tipo_evento IN ('payment.succeeded','payment.failed','payment.refunded'))"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.evento_pago_mock "
        "WHERE tipo_evento='payment.refunded') THEN "
        "RAISE EXCEPTION 'Cannot downgrade while payment.refunded events exist'; "
        "END IF; END $$"
    )
    op.execute(
        "ALTER TABLE public.evento_pago_mock "
        "DROP CONSTRAINT ck_evento_pago_mock_tipo_evento, "
        "ADD CONSTRAINT evento_pago_mock_tipo_evento_check CHECK "
        "(tipo_evento IN ('payment.succeeded','payment.failed'))"
    )
