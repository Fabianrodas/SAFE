"""Persist public contact requests and consent for operational follow-up."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0052_public_contact_requests"
down_revision: str | None = "0051_simulation_parameters"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "solicitud_contacto_publica",
        sa.Column("solicitud_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("clave_idempotencia", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("payload_sha256", sa.String(length=64), nullable=False),
        sa.Column("nombres", sa.String(length=100), nullable=False),
        sa.Column("apellidos", sa.String(length=100), nullable=False),
        sa.Column("empresa", sa.String(length=160), nullable=False),
        sa.Column("correo", sa.String(length=254), nullable=False),
        sa.Column(
            "intereses",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("mensaje", sa.Text(), nullable=True),
        sa.Column("documento_privacidad_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("consentimiento_en", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "estado",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'RECIBIDA'"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "estado IN ('RECIBIDA','EN_REVISION','CONTACTADA','CERRADA')",
            name="ck_solicitud_contacto_publica_estado",
        ),
        sa.ForeignKeyConstraint(
            ["documento_privacidad_id"],
            ["public.documento_legal.documento_legal_id"],
            name="fk_solicitud_contacto_publica_documento_privacidad",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("solicitud_id", name="pk_solicitud_contacto_publica"),
        sa.UniqueConstraint(
            "clave_idempotencia",
            name="uq_solicitud_contacto_publica_idempotencia",
        ),
        schema="public",
    )
    op.create_index(
        "ix_solicitud_contacto_publica_estado_created_at",
        "solicitud_contacto_publica",
        ["estado", "created_at"],
        schema="public",
    )


def downgrade() -> None:
    refuse_downgrade_if("solicitud_contacto_publica")
    op.drop_index(
        "ix_solicitud_contacto_publica_estado_created_at",
        table_name="solicitud_contacto_publica",
        schema="public",
    )
    op.drop_table("solicitud_contacto_publica", schema="public")
