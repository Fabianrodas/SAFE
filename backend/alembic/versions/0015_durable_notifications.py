"""Add per-user ownership and idempotency to durable company notifications."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0015_durable_notifications"
down_revision: str | None = "0014_obligation_catalog"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.notificacion_empresa "
        "ADD COLUMN destinatario_usuario_id uuid, ADD COLUMN dedupe_key varchar(180)"
    )
    op.execute(
        "ALTER TABLE public.notificacion_empresa ADD CONSTRAINT "
        "fk_notificacion_destinatario FOREIGN KEY (destinatario_usuario_id) "
        "REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE CASCADE"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_notificacion_empresa_dedupe "
        "ON public.notificacion_empresa (dedupe_key) WHERE dedupe_key IS NOT NULL"
    )
    op.execute(
        "CREATE INDEX idx_notificacion_usuario_inbox "
        "ON public.notificacion_empresa (destinatario_usuario_id, created_at DESC) "
        "WHERE destinatario_usuario_id IS NOT NULL"
    )


def downgrade() -> None:
    has_reminders = op.get_bind().scalar(
        text(
            "SELECT EXISTS (SELECT 1 FROM public.notificacion_empresa "
            "WHERE dedupe_key IS NOT NULL OR destinatario_usuario_id IS NOT NULL)"
        )
    )
    if has_reminders:
        raise RuntimeError(
            "Cannot downgrade durable notifications while per-user notifications exist"
        )
    op.execute("DROP INDEX public.idx_notificacion_usuario_inbox")
    op.execute("DROP INDEX public.uq_notificacion_empresa_dedupe")
    op.execute(
        "ALTER TABLE public.notificacion_empresa DROP CONSTRAINT fk_notificacion_destinatario"
    )
    op.execute(
        "ALTER TABLE public.notificacion_empresa "
        "DROP COLUMN dedupe_key, DROP COLUMN destinatario_usuario_id"
    )
