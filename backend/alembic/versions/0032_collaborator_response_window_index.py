"""Index collaborator dashboard response windows without scanning full history."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0032_collab_response_window_idx"
down_revision: str | None = "0031_admin_ops_audit_indexes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # This is the head migration, so online index creation cannot be followed
    # by another migration that might fail after the autocommit boundary.
    with op.get_context().autocommit_block():
        op.create_index(
            "idx_solicitud_colaborador_fecha_respuesta",
            "solicitud_contacto",
            ["colaborador_id", "fecha_respuesta"],
            schema="public",
            postgresql_where=text("fecha_respuesta IS NOT NULL"),
            postgresql_concurrently=True,
            if_not_exists=True,
        )


def downgrade() -> None:
    # Keep downgrade transactional so a later failed downgrade rolls this back
    # together with alembic_version instead of leaving schema/version divergent.
    op.drop_index(
        "idx_solicitud_colaborador_fecha_respuesta",
        table_name="solicitud_contacto",
        schema="public",
    )
