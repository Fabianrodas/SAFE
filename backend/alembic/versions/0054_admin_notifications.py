"""Allow per-user notices without a company, for administrators (postulaciones e incidencias)."""

from collections.abc import Sequence

from alembic import op

revision: str = "0054_admin_notifications"
down_revision: str | None = "0053_cash_flow"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # La bandeja por usuario ya existe (0015); un aviso sin empresa necesita destinatario.
    op.execute("ALTER TABLE public.notificacion_empresa ALTER COLUMN empresa_id DROP NOT NULL")
    op.execute(
        "ALTER TABLE public.notificacion_empresa ADD CONSTRAINT ck_notif_empresa_destino "
        "CHECK (empresa_id IS NOT NULL OR destinatario_usuario_id IS NOT NULL)"
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM public.notificacion_empresa WHERE empresa_id IS NULL) THEN
                RAISE EXCEPTION 'No se pueden revertir avisos de administración existentes.';
            END IF;
        END $$
        """
    )
    op.execute("ALTER TABLE public.notificacion_empresa DROP CONSTRAINT ck_notif_empresa_destino")
    op.execute("ALTER TABLE public.notificacion_empresa ALTER COLUMN empresa_id SET NOT NULL")
