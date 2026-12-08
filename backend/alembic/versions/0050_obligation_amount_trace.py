"""Store explicit status and customer-safe provenance for obligation estimates."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0050_obligation_amount_trace"
down_revision: str | None = "0049_obligation_reconcile"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "obligacion_empresa",
        sa.Column(
            "estado_monto",
            sa.String(32),
            server_default="PENDIENTE_REVISION",
            nullable=False,
        ),
        schema="public",
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column("traza_monto", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        schema="public",
    )
    op.execute(
        "UPDATE public.obligacion_empresa instance SET estado_monto=CASE "
        "WHEN NOT obligation.permite_monto_estimado THEN 'NO_APLICA' "
        "WHEN instance.base_calculo IS NOT NULL OR instance.monto_estimado IS NOT NULL "
        "THEN 'PENDIENTE_REVISION' ELSE 'SIN_DATOS_PARA_ESTIMAR' END "
        "FROM public.obligacion obligation WHERE obligation.obligacion_id=instance.obligacion_id"
    )
    op.create_check_constraint(
        "ck_obligacion_empresa_estado_monto",
        "obligacion_empresa",
        "estado_monto IN ('NO_APLICA','SIN_DATOS_PARA_ESTIMAR','PENDIENTE_REVISION',"
        "'CERO_COMPROBADO','ESTIMADO')",
        schema="public",
    )
    op.create_check_constraint(
        "ck_obligacion_empresa_monto_trazable",
        "obligacion_empresa",
        "estado_monto NOT IN ('CERO_COMPROBADO','ESTIMADO') OR "
        "(monto_estimado IS NOT NULL AND traza_monto IS NOT NULL "
        "AND jsonb_typeof(traza_monto)='object')",
        schema="public",
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "obligacion_empresa",
        "estado_monto <> 'PENDIENTE_REVISION' OR traza_monto IS NOT NULL",
    )
    op.drop_constraint(
        "ck_obligacion_empresa_monto_trazable",
        "obligacion_empresa",
        schema="public",
        type_="check",
    )
    op.drop_constraint(
        "ck_obligacion_empresa_estado_monto",
        "obligacion_empresa",
        schema="public",
        type_="check",
    )
    op.drop_column("obligacion_empresa", "traza_monto", schema="public")
    op.drop_column("obligacion_empresa", "estado_monto", schema="public")
