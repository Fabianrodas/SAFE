"""Remember which appointment start a reminder was sent for (reschedules get a new one)."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0055_appointment_reminders"
down_revision: str | None = "0054_admin_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE public.cita ADD COLUMN recordatorio_para timestamptz")
    op.execute(
        "CREATE INDEX idx_cita_recordatorio_pendiente ON public.cita (fecha_inicio) "
        "WHERE estado IN ('PROGRAMADA','CONFIRMADA')"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "cita",
        "recordatorio_para IS NOT NULL",
    )
    op.execute("DROP INDEX public.idx_cita_recordatorio_pendiente")
    op.execute("ALTER TABLE public.cita DROP COLUMN recordatorio_para")
