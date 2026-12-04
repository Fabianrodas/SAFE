"""Index paid Marketplace reservations while they await a collaborator decision."""

from collections.abc import Sequence

from alembic import op

revision: str = "0040_marketplace_paid_slots"
down_revision: str | None = "0039_financial_draft_values"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE INDEX idx_solicitud_paid_marketplace_slots "
        "ON public.solicitud_contacto "
        "(colaborador_id,fecha_slot_inicio,fecha_slot_fin) "
        "WHERE estado IN ('ENVIADA','ACEPTADA') AND fecha_slot_inicio IS NOT NULL"
    )


def downgrade() -> None:
    op.execute("DROP INDEX public.idx_solicitud_paid_marketplace_slots")
