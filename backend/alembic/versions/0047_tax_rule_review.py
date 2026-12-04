"""Add review, publication provenance and withholding criteria to tax rules."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0047_tax_rule_review"
down_revision: str | None = "0046_company_size_sales"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "regla_obligacion",
        sa.Column("requiere_agente_retencion", sa.Boolean(), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column(
            "estado_publicacion",
            sa.String(20),
            nullable=False,
            server_default="PUBLICADA",
        ),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("revision_solicitada_por", sa.UUID(), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("revision_solicitada_en", sa.DateTime(timezone=True), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("revisada_por", sa.UUID(), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("revisada_en", sa.DateTime(timezone=True), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("revision_aprobada", sa.Boolean(), nullable=False, server_default=sa.false()),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("motivo_revision", sa.String(2000), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("publicada_por", sa.UUID(), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("publicada_en", sa.DateTime(timezone=True), nullable=True),
        schema="public",
    )
    op.add_column(
        "regla_obligacion",
        sa.Column("motivo_publicacion", sa.String(2000), nullable=True),
        schema="public",
    )

    for column, constraint in (
        ("revision_solicitada_por", op.f("fk_regla_obligacion_revision_solicitada_por")),
        ("revisada_por", op.f("fk_regla_obligacion_revisada_por")),
        ("publicada_por", op.f("fk_regla_obligacion_publicada_por")),
    ):
        op.create_foreign_key(
            constraint,
            "regla_obligacion",
            "usuario",
            [column],
            ["usuario_id"],
            source_schema="public",
            referent_schema="public",
            onupdate="CASCADE",
            ondelete="SET NULL",
        )

    op.create_check_constraint(
        op.f("ck_regla_obligacion_estado_publicacion"),
        "regla_obligacion",
        "estado_publicacion IN ('BORRADOR','EN_REVISION','PUBLICADA')",
        schema="public",
    )
    op.create_check_constraint(
        op.f("ck_regla_obligacion_revision_aprobada"),
        "regla_obligacion",
        "NOT revision_aprobada OR ("
        "estado_publicacion IN ('EN_REVISION','PUBLICADA') AND revisada_por IS NOT NULL "
        "AND revisada_en IS NOT NULL AND "
        "(NULLIF(BTRIM(formula_fecha),'') IS NULL OR formula_fecha_validada) "
        "AND (NULLIF(BTRIM(formula_monto),'') IS NULL OR formula_monto_validada))",
        schema="public",
    )
    op.create_check_constraint(
        op.f("ck_regla_obligacion_publicacion_trazable"),
        "regla_obligacion",
        "publicada_en IS NULL OR (estado_publicacion='PUBLICADA' AND revision_aprobada "
        "AND publicada_por IS NOT NULL AND motivo_publicacion IS NOT NULL "
        "AND length(btrim(motivo_publicacion)) >= 10 AND norma_legal_id IS NOT NULL)",
        schema="public",
    )
    op.create_index(
        "ix_regla_obligacion_estado_vigencia",
        "regla_obligacion",
        ["obligacion_id", "estado_publicacion", "vigente_desde"],
        schema="public",
    )


def downgrade() -> None:
    bind = op.get_bind()
    has_workflow_data = bind.scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM public.regla_obligacion WHERE "
            "requiere_agente_retencion IS NOT NULL OR estado_publicacion <> 'PUBLICADA' "
            "OR revision_solicitada_por IS NOT NULL OR revision_solicitada_en IS NOT NULL "
            "OR revisada_por IS NOT NULL OR revisada_en IS NOT NULL OR revision_aprobada "
            "OR motivo_revision IS NOT NULL OR publicada_por IS NOT NULL "
            "OR publicada_en IS NOT NULL OR motivo_publicacion IS NOT NULL)"
        )
    )
    if has_workflow_data:
        raise RuntimeError("Cannot remove normative rule workflow data while reviewed rules exist")

    op.drop_index(
        "ix_regla_obligacion_estado_vigencia", table_name="regla_obligacion", schema="public"
    )
    op.drop_constraint(
        op.f("ck_regla_obligacion_publicacion_trazable"), "regla_obligacion", schema="public"
    )
    op.drop_constraint(
        op.f("ck_regla_obligacion_revision_aprobada"), "regla_obligacion", schema="public"
    )
    op.drop_constraint(
        op.f("ck_regla_obligacion_estado_publicacion"), "regla_obligacion", schema="public"
    )
    for constraint in (
        op.f("fk_regla_obligacion_publicada_por"),
        op.f("fk_regla_obligacion_revisada_por"),
        op.f("fk_regla_obligacion_revision_solicitada_por"),
    ):
        op.drop_constraint(constraint, "regla_obligacion", schema="public", type_="foreignkey")
    for column in (
        "motivo_publicacion",
        "publicada_en",
        "publicada_por",
        "motivo_revision",
        "revision_aprobada",
        "revisada_en",
        "revisada_por",
        "revision_solicitada_en",
        "revision_solicitada_por",
        "estado_publicacion",
        "requiere_agente_retencion",
    ):
        op.drop_column("regla_obligacion", column, schema="public")
