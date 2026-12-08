"""Preserve financial draft field presence and add optimistic draft revisions."""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0039_financial_draft_values"
down_revision: str | None = "0038_company_onboarding"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FIXED_CODES = (
    "EFECTIVO",
    "CUENTAS_COBRAR",
    "INVENTARIOS",
    "OTROS_ACTIVOS_CORRIENTES",
    "ACTIVO_FIJO_NETO",
    "OTROS_ACTIVOS_NO_CORRIENTES",
    "CUENTAS_PAGAR",
    "DEUDA_CORTO_PLAZO",
    "OTROS_PASIVOS_CORRIENTES",
    "DEUDA_LARGO_PLAZO",
    "OTROS_PASIVOS_NO_CORRIENTES",
    "CAPITAL_SOCIAL",
    "RESULTADOS_ACUMULADOS",
    "INGRESOS_OPERACIONALES",
    "OTROS_INGRESOS",
    "COSTO_VENTAS",
    "GASTOS_ADMINISTRACION",
    "GASTOS_VENTAS",
    "OTROS_GASTOS_OPERACIONALES",
    "GASTOS_FINANCIEROS",
    "IMPUESTO_RENTA",
    "FLUJO_OPERACION",
    "FLUJO_INVERSION",
    "FLUJO_FINANCIAMIENTO",
    "COMPRAS_PERIODO",
)


def upgrade() -> None:
    op.add_column(
        "registro_financiero",
        sa.Column(
            "conceptos_ingresados",
            JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        schema="public",
    )
    op.add_column(
        "registro_financiero",
        sa.Column(
            "revision_borrador",
            sa.Integer(),
            server_default="1",
            nullable=False,
        ),
        schema="public",
    )
    codes = json.dumps(FIXED_CODES, separators=(",", ":"))
    # The backfill changes metadata only. Keep the financial-value guard
    # disabled for this update so legacy confirmed records remain immutable.
    op.execute(
        "ALTER TABLE public.registro_financiero DISABLE TRIGGER trg_registro_financiero_preparar"
    )
    op.execute(
        sa.text(
            "UPDATE public.registro_financiero SET conceptos_ingresados=CAST(:codes AS jsonb)"
        ).bindparams(codes=codes)
    )
    op.execute(
        "ALTER TABLE public.registro_financiero ENABLE TRIGGER trg_registro_financiero_preparar"
    )
    op.create_check_constraint(
        "draft_metadata",
        "registro_financiero",
        "jsonb_typeof(conceptos_ingresados) = 'array' AND revision_borrador > 0",
        schema="public",
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "registro_financiero",
        "revision_borrador <> 1 OR conceptos_ingresados <> '[]'::jsonb",
    )
    op.drop_constraint(
        "draft_metadata",
        "registro_financiero",
        schema="public",
        type_="check",
    )
    op.drop_column("registro_financiero", "revision_borrador", schema="public")
    op.drop_column("registro_financiero", "conceptos_ingresados", schema="public")
