"""Index operational history and authentication alerts by their read patterns."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0031_admin_ops_audit_indexes"
down_revision: str | None = "0030_simulation_rule_versions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "idx_log_sistema_created_id",
        "log_sistema",
        ["created_at", "log_id"],
        schema="public",
    )
    op.create_index(
        "idx_auditoria_created_id",
        "auditoria_cambio",
        ["created_at", "auditoria_cambio_id"],
        schema="public",
    )
    op.create_index(
        "idx_incidencia_created_id",
        "incidencia",
        ["created_at", "incidencia_id"],
        schema="public",
    )
    op.create_index(
        "idx_log_auth_outcome_ip_created_id",
        "log_sistema",
        ["direccion_ip", "created_at", "log_id"],
        schema="public",
        postgresql_include=["accion"],
        postgresql_where=text(
            "direccion_ip IS NOT NULL AND modulo='identity' "
            "AND accion IN ('AUTH_LOGIN_SUCCESS','AUTH_LOGIN_FAILURE')"
        ),
    )


def downgrade() -> None:
    op.drop_index("idx_log_auth_outcome_ip_created_id", table_name="log_sistema", schema="public")
    op.drop_index("idx_incidencia_created_id", table_name="incidencia", schema="public")
    op.drop_index("idx_auditoria_created_id", table_name="auditoria_cambio", schema="public")
    op.drop_index("idx_log_sistema_created_id", table_name="log_sistema", schema="public")
