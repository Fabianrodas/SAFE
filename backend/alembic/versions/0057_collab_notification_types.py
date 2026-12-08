"""Only real categories in the collaborator inbox: one unknown type broke the whole list (500)."""

from collections.abc import Sequence

from alembic import op

revision: str = "0057_collab_notification_types"
down_revision: str | None = "0056_communications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # El seeder demo anterior guardaba tipo='DEMO'; se reubica cada aviso en su categoría real.
    op.execute(
        """
        UPDATE public.notificacion_colaborador SET tipo = CASE
            WHEN titulo ILIKE '%solicitud%' THEN 'NEW_REQUEST'
            WHEN titulo ILIKE '%reseña%' THEN 'NEW_REVIEW'
            WHEN titulo ILIKE '%sesión%' OR titulo ILIKE '%cita%' THEN 'APPOINTMENT_REMINDER'
            ELSE 'PRODUCT_UPDATES'
        END
        WHERE tipo NOT IN ('NEW_REQUEST','APPOINTMENT_REMINDER','CANCELLATION_RESCHEDULE',
                           'NEW_REVIEW','PRODUCT_UPDATES')
        """
    )
    op.execute(
        """
        ALTER TABLE public.notificacion_colaborador ADD CONSTRAINT ck_notif_colab_tipo
        CHECK (tipo IN ('NEW_REQUEST','APPOINTMENT_REMINDER','CANCELLATION_RESCHEDULE',
                        'NEW_REVIEW','PRODUCT_UPDATES'))
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE public.notificacion_colaborador DROP CONSTRAINT ck_notif_colab_tipo")
