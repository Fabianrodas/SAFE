"""Persist collaborator notification preferences by category."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0026_col_notif_prefs"
down_revision: str | None = "0025_mock_payment_refunds"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.preferencia_notificacion_colaborador ("
        "preferencia_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "
        "colaborador_id uuid NOT NULL REFERENCES public.colaborador(colaborador_id) "
        "ON UPDATE CASCADE ON DELETE CASCADE, "
        "categoria varchar(40) NOT NULL, "
        "correo_activo boolean NOT NULL, "
        "frecuencia varchar(20) NOT NULL, "
        "created_at timestamptz NOT NULL DEFAULT clock_timestamp(), "
        "updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), "
        "CONSTRAINT uq_preferencia_notif_colab_categoria UNIQUE(colaborador_id,categoria), "
        "CONSTRAINT ck_preferencia_notif_colab_categoria CHECK (categoria IN "
        "('NEW_REQUEST','APPOINTMENT_REMINDER','CANCELLATION_RESCHEDULE','NEW_REVIEW',"
        "'PRODUCT_UPDATES')), "
        "CONSTRAINT ck_preferencia_notif_colab_frecuencia CHECK (frecuencia IN "
        "('INMEDIATA','DIARIA','SEMANAL','MENSUAL','NINGUNA'))"
        ")"
    )


def downgrade() -> None:
    refuse_downgrade_if("preferencia_notificacion_colaborador")
    op.execute("DROP TABLE public.preferencia_notificacion_colaborador")
