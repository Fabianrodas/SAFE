"""Preserve obligation history when a confirmed profile change invalidates a cycle."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0049_obligation_profile_reconciliation"
down_revision: str | None = "0048_tax_fiscal_calendar"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "obligacion_empresa",
        sa.Column("retirada_perfil_en", sa.Date(), nullable=True),
        schema="public",
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column("motivo_retiro", sa.String(80), nullable=True),
        schema="public",
    )
    op.drop_constraint(
        "uq_obligacion_empresa_ciclo",
        "obligacion_empresa",
        schema="public",
        type_="unique",
    )
    op.create_index(
        "uq_obligacion_empresa_ciclo_activo",
        "obligacion_empresa",
        ["empresa_id", "obligacion_id", "periodo", "periodicidad_aplicada"],
        unique=True,
        schema="public",
        postgresql_where=sa.text("retirada_perfil_en IS NULL"),
    )
    op.create_check_constraint(
        op.f("ck_obligacion_empresa_retiro_perfil"),
        "obligacion_empresa",
        "(retirada_perfil_en IS NULL AND motivo_retiro IS NULL) OR "
        "(retirada_perfil_en IS NOT NULL AND estado='NO_APLICA' AND motivo_retiro IN "
        "('PROFILE_MISMATCH','PROFILE_PERIODICITY_CHANGED',"
        "'PROFILE_PERIODICITY_NOT_APPLICABLE'))",
        schema="public",
    )
    op.create_table(
        "obligacion_empresa_revision",
        sa.Column(
            "obligacion_empresa_revision_id",
            sa.Uuid(),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obligacion_empresa_id", sa.Uuid(), nullable=False),
        sa.Column("usuario_id", sa.Uuid(), nullable=False),
        sa.Column("regla_obligacion_id", sa.Uuid(), nullable=True),
        sa.Column("efectiva_desde", sa.Date(), nullable=False),
        sa.Column("motivo", sa.String(80), nullable=False),
        sa.Column("perfil_snapshot", postgresql.JSONB(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("clock_timestamp()"),
        ),
        sa.PrimaryKeyConstraint("obligacion_empresa_revision_id"),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["public.empresa.empresa_id"],
            name="fk_obligacion_revision_empresa",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obligacion_empresa_id"],
            ["public.obligacion_empresa.obligacion_empresa_id"],
            name="fk_obligacion_revision_instancia",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["public.usuario.usuario_id"],
            name="fk_obligacion_revision_usuario",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "motivo IN ('PROFILE_MISMATCH','PROFILE_PERIODICITY_CHANGED',"
            "'PROFILE_PERIODICITY_NOT_APPLICABLE')",
            name=op.f("ck_obligacion_revision_motivo"),
        ),
        schema="public",
    )
    op.create_index(
        "ix_obligacion_revision_empresa_fecha",
        "obligacion_empresa_revision",
        ["empresa_id", "efectiva_desde", "created_at"],
        schema="public",
    )


def downgrade() -> None:
    has_duplicate_cycles = op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS(SELECT 1 FROM public.obligacion_empresa "
            "GROUP BY empresa_id,obligacion_id,periodo,periodicidad_aplicada "
            "HAVING count(*)>1)"
        )
    )
    if has_duplicate_cycles:
        raise RuntimeError("Cannot restore cycle uniqueness while retired and active rows coexist")
    op.drop_index(
        "ix_obligacion_revision_empresa_fecha",
        table_name="obligacion_empresa_revision",
        schema="public",
    )
    op.drop_table("obligacion_empresa_revision", schema="public")
    op.drop_constraint(
        op.f("ck_obligacion_empresa_retiro_perfil"),
        "obligacion_empresa",
        schema="public",
        type_="check",
    )
    op.drop_index(
        "uq_obligacion_empresa_ciclo_activo",
        table_name="obligacion_empresa",
        schema="public",
    )
    op.create_unique_constraint(
        "uq_obligacion_empresa_ciclo",
        "obligacion_empresa",
        ["empresa_id", "obligacion_id", "periodo", "periodicidad_aplicada"],
        schema="public",
    )
    op.drop_column("obligacion_empresa", "motivo_retiro", schema="public")
    op.drop_column("obligacion_empresa", "retirada_perfil_en", schema="public")
