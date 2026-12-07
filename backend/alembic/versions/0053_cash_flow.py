"""Persist company cash balances, planned movements and settlements."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0053_cash_flow"
down_revision: str | None = "0052_public_contact_requests"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "saldo_inicial_caja",
        sa.Column("empresa_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("monto", sa.Numeric(18, 2), nullable=False, server_default="0"),
        sa.Column("moneda", sa.String(3), nullable=False, server_default="USD"),
        sa.Column("fecha_corte", sa.Date(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["empresa_id"], ["public.empresa.empresa_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("empresa_id", name="pk_saldo_inicial_caja"),
        sa.CheckConstraint("moneda='USD'", name="moneda"),
        sa.CheckConstraint("revision > 0", name="revision"),
        schema="public",
    )
    op.create_table(
        "movimiento_caja",
        sa.Column(
            "movimiento_id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("empresa_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tipo", sa.String(12), nullable=False),
        sa.Column("concepto", sa.String(180), nullable=False),
        sa.Column("monto", sa.Numeric(18, 2), nullable=False),
        sa.Column("moneda", sa.String(3), nullable=False, server_default="USD"),
        sa.Column("fecha_prevista", sa.Date(), nullable=False),
        sa.Column("obligacion_empresa_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("estado", sa.String(16), nullable=False, server_default="PROGRAMADO"),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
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
        sa.ForeignKeyConstraint(["empresa_id"], ["public.empresa.empresa_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["obligacion_empresa_id"],
            ["public.obligacion_empresa.obligacion_empresa_id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(["created_by"], ["public.usuario.usuario_id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["updated_by"], ["public.usuario.usuario_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("movimiento_id", name="pk_movimiento_caja"),
        sa.CheckConstraint("tipo IN ('COBRO','PAGO')", name="tipo"),
        sa.CheckConstraint("monto > 0", name="monto_positive"),
        sa.CheckConstraint("moneda='USD'", name="moneda"),
        sa.CheckConstraint("estado IN ('PROGRAMADO','CANCELADO')", name="estado"),
        sa.CheckConstraint("revision > 0", name="revision"),
        sa.CheckConstraint("length(btrim(concepto)) > 0", name="concepto"),
        schema="public",
    )
    op.create_table(
        "ejecucion_movimiento_caja",
        sa.Column(
            "ejecucion_id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("movimiento_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tipo_evento", sa.String(12), nullable=False),
        sa.Column("monto", sa.Numeric(18, 2), nullable=False),
        sa.Column("fecha_efectiva", sa.Date(), nullable=False),
        sa.Column("revierte_ejecucion_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["movimiento_id"], ["public.movimiento_caja.movimiento_id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["revierte_ejecucion_id"],
            ["public.ejecucion_movimiento_caja.ejecucion_id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(["created_by"], ["public.usuario.usuario_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("ejecucion_id", name="pk_ejecucion_movimiento_caja"),
        sa.UniqueConstraint("revierte_ejecucion_id", name="uq_ejecucion_movimiento_caja_reversal"),
        sa.CheckConstraint("tipo_evento IN ('EJECUCION','REVERSO')", name="tipo"),
        sa.CheckConstraint("monto > 0", name="monto_positive"),
        sa.CheckConstraint(
            "(tipo_evento='EJECUCION' AND revierte_ejecucion_id IS NULL) OR "
            "(tipo_evento='REVERSO' AND revierte_ejecucion_id IS NOT NULL)",
            name="reversal_shape",
        ),
        schema="public",
    )
    op.create_index(
        "uq_movimiento_caja_obligacion_activa",
        "movimiento_caja",
        ["obligacion_empresa_id"],
        unique=True,
        postgresql_where=sa.text("obligacion_empresa_id IS NOT NULL AND estado<>'CANCELADO'"),
        schema="public",
    )
    op.create_index(
        "ix_movimiento_caja_empresa_fecha",
        "movimiento_caja",
        ["empresa_id", "fecha_prevista", "movimiento_id"],
        schema="public",
    )
    op.create_index(
        "ix_ejecucion_movimiento_caja_movimiento_fecha",
        "ejecucion_movimiento_caja",
        ["movimiento_id", "fecha_efectiva", "created_at"],
        schema="public",
    )
    op.execute(
        "CREATE TRIGGER trg_ejecucion_movimiento_caja_no_mutation "
        "BEFORE UPDATE OR DELETE ON public.ejecucion_movimiento_caja "
        "FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation()"
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM public.ejecucion_movimiento_caja)
               OR EXISTS (SELECT 1 FROM public.movimiento_caja)
               OR EXISTS (SELECT 1 FROM public.saldo_inicial_caja) THEN
                RAISE EXCEPTION 'No se puede eliminar el historial de caja que contiene datos.';
            END IF;
        END $$
        """
    )
    op.drop_index(
        "uq_movimiento_caja_obligacion_activa",
        table_name="movimiento_caja",
        schema="public",
    )
    op.drop_table("ejecucion_movimiento_caja", schema="public")
    op.drop_table("movimiento_caja", schema="public")
    op.drop_table("saldo_inicial_caja", schema="public")
