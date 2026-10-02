"""Ensure a collaborator has at most one active primary specialty."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0022_collaborator_specialties"
down_revision: str | None = "0021_collaborator_activation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    duplicates = op.get_bind().scalar(
        text(
            "SELECT count(*) FROM (SELECT colaborador_id FROM public.colaborador_especialidad "
            "WHERE activo AND es_principal GROUP BY colaborador_id HAVING count(*)>1) conflicts"
        )
    )
    if duplicates:
        raise RuntimeError("Reconcile duplicate active primary specialties before upgrading.")
    op.create_index(
        "uq_collaborator_active_principal",
        "colaborador_especialidad",
        ["colaborador_id"],
        unique=True,
        schema="public",
        postgresql_where=text("activo AND es_principal"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_collaborator_active_principal", table_name="colaborador_especialidad", schema="public"
    )
