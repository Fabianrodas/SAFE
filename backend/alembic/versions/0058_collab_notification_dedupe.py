"""Collaborator notifications get the same optional dedupe key as company ones.

Without it, moving an appointment back to an hour that was already reminded
reminded the collaborator twice (the company side was already deduplicated).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0058_collab_notification_dedupe"
down_revision: str | None = "0057_collab_notification_types"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE public.notificacion_colaborador ADD COLUMN dedupe_key text")
    op.execute(
        "CREATE UNIQUE INDEX ux_notif_colab_dedupe "
        "ON public.notificacion_colaborador (colaborador_id, dedupe_key) "
        "WHERE dedupe_key IS NOT NULL"
    )


def downgrade() -> None:
    op.execute("DROP INDEX public.ux_notif_colab_dedupe")
    op.execute("ALTER TABLE public.notificacion_colaborador DROP COLUMN dedupe_key")
