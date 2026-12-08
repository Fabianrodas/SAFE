"""Persist service icons and per-owner idempotent creation."""

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision = "0023_collaborator_services"
down_revision = "0022_collaborator_specialties"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.servicio_profesional "
        "ADD COLUMN icon_key varchar(20) NOT NULL DEFAULT 'accounting',"
        "ADD COLUMN create_request_id uuid, ADD COLUMN create_payload_hash char(64),"
        "ADD CONSTRAINT ck_service_icon CHECK (icon_key IN "
        "('analytics','calculator','documents','tax','legal','business','growth','accounting')),"
        "ADD CONSTRAINT ck_service_create_metadata CHECK "
        "((create_request_id IS NULL) = (create_payload_hash IS NULL))"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_service_create_request ON public.servicio_profesional "
        "(colaborador_id,create_request_id) WHERE create_request_id IS NOT NULL"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "servicio_profesional",
        "icon_key <> 'accounting' OR create_request_id IS NOT NULL",
    )
    op.execute("DROP INDEX public.uq_service_create_request")
    op.execute(
        "ALTER TABLE public.servicio_profesional DROP CONSTRAINT ck_service_create_metadata,"
        "DROP CONSTRAINT ck_service_icon,DROP COLUMN create_payload_hash,"
        "DROP COLUMN create_request_id,DROP COLUMN icon_key"
    )
