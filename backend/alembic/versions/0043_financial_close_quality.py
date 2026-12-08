"""Record explicit no-activity monthly financial closes."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0043_financial_close_quality"
down_revision: str | None = "0042_marketplace_lifecycle"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "registro_financiero",
        sa.Column(
            "sin_actividad",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        schema="public",
    )
    op.add_column(
        "registro_financiero",
        sa.Column(
            "cierre_completo",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        schema="public",
    )

    # Preserve the usable history while classifying older active records
    # conservatively. A legacy month with only zero movements is not silently
    # treated as a no-activity month because the old contract had no explicit
    # declaration for that case.
    # This metadata-only backfill must not pass through the trigger that makes
    # confirmed financial values immutable.
    op.execute(
        "ALTER TABLE public.registro_financiero DISABLE TRIGGER trg_registro_financiero_preparar"
    )
    op.execute(
        sa.text(
            "UPDATE public.registro_financiero record SET cierre_completo=("
            "record.estado IN ('VIGENTE','REEMPLAZADO') "
            "AND record.balance_cuadrado "
            "AND abs(record.descuadre_balance) <= 1.00 "
            "AND record.conceptos_ingresados ?& ARRAY["
            "'EFECTIVO','CUENTAS_COBRAR','INVENTARIOS','OTROS_ACTIVOS_CORRIENTES',"
            "'ACTIVO_FIJO_NETO','OTROS_ACTIVOS_NO_CORRIENTES','CUENTAS_PAGAR',"
            "'DEUDA_CORTO_PLAZO','OTROS_PASIVOS_CORRIENTES','DEUDA_LARGO_PLAZO',"
            "'OTROS_PASIVOS_NO_CORRIENTES','CAPITAL_SOCIAL','RESULTADOS_ACUMULADOS',"
            "'INGRESOS_OPERACIONALES','OTROS_INGRESOS','COSTO_VENTAS',"
            "'GASTOS_ADMINISTRACION','GASTOS_VENTAS','OTROS_GASTOS_OPERACIONALES',"
            "'GASTOS_FINANCIEROS','IMPUESTO_RENTA']::text[] "
            "AND record.efectivo_equivalentes IS NOT NULL "
            "AND record.cuentas_por_cobrar IS NOT NULL "
            "AND record.inventarios IS NOT NULL "
            "AND record.otros_activos_corrientes IS NOT NULL "
            "AND record.activo_fijo_neto IS NOT NULL "
            "AND record.otros_activos_no_corrientes IS NOT NULL "
            "AND record.cuentas_por_pagar IS NOT NULL "
            "AND record.deuda_corto_plazo IS NOT NULL "
            "AND record.otros_pasivos_corrientes IS NOT NULL "
            "AND record.deuda_largo_plazo IS NOT NULL "
            "AND record.otros_pasivos_no_corrientes IS NOT NULL "
            "AND record.capital_social IS NOT NULL "
            "AND record.resultados_acumulados IS NOT NULL "
            "AND record.ingresos_operacionales IS NOT NULL "
            "AND record.otros_ingresos IS NOT NULL "
            "AND record.costo_ventas IS NOT NULL "
            "AND record.gastos_administracion IS NOT NULL "
            "AND record.gastos_ventas IS NOT NULL "
            "AND record.otros_gastos_operacionales IS NOT NULL "
            "AND record.gastos_financieros IS NOT NULL "
            "AND record.impuesto_renta IS NOT NULL "
            "AND (COALESCE(record.ingresos_operacionales,0) <> 0 "
            "OR COALESCE(record.otros_ingresos,0) <> 0 "
            "OR COALESCE(record.costo_ventas,0) <> 0 "
            "OR COALESCE(record.gastos_administracion,0) <> 0 "
            "OR COALESCE(record.gastos_ventas,0) <> 0 "
            "OR COALESCE(record.otros_gastos_operacionales,0) <> 0 "
            "OR COALESCE(record.gastos_financieros,0) <> 0 "
            "OR COALESCE(record.impuesto_renta,0) <> 0 "
            "OR COALESCE(record.flujo_operacion,0) <> 0 "
            "OR COALESCE(record.flujo_inversion,0) <> 0 "
            "OR COALESCE(record.flujo_financiamiento,0) <> 0 "
            "OR COALESCE(record.compras_periodo,0) <> 0 "
            "OR EXISTS (SELECT 1 FROM public.valor_financiero value "
            "JOIN public.concepto_financiero concept USING (concepto_financiero_id) "
            "WHERE value.registro_financiero_id=record.registro_financiero_id "
            "AND concept.codigo IN ('CAPEX','DEPRECIACION','COSTO_LABORAL','GASTO_ID',"
            "'UNIDADES_VENDIDAS') AND value.valor_numerico IS NOT NULL "
            "AND value.valor_numerico <> 0)) "
            "AND NOT EXISTS (SELECT 1 FROM public.concepto_financiero concept "
            "LEFT JOIN public.cluster_concepto_financiero cluster_concept "
            "ON cluster_concept.concepto_financiero_id=concept.concepto_financiero_id "
            "AND cluster_concept.cluster_id=record.cluster_id_snapshot "
            "WHERE concept.activo AND (concept.es_universal "
            "OR cluster_concept.cluster_concepto_id IS NOT NULL) "
            "AND (concept.obligatorio OR COALESCE(cluster_concept.obligatorio,false)) "
            "AND concept.codigo NOT IN ('EFECTIVO','CUENTAS_COBRAR','INVENTARIOS',"
            "'OTROS_ACTIVOS_CORRIENTES','ACTIVO_FIJO_NETO','OTROS_ACTIVOS_NO_CORRIENTES',"
            "'CUENTAS_PAGAR','DEUDA_CORTO_PLAZO','OTROS_PASIVOS_CORRIENTES',"
            "'DEUDA_LARGO_PLAZO','OTROS_PASIVOS_NO_CORRIENTES','CAPITAL_SOCIAL',"
            "'RESULTADOS_ACUMULADOS','INGRESOS_OPERACIONALES','OTROS_INGRESOS',"
            "'COSTO_VENTAS','GASTOS_ADMINISTRACION','GASTOS_VENTAS',"
            "'OTROS_GASTOS_OPERACIONALES','GASTOS_FINANCIEROS','IMPUESTO_RENTA') "
            "AND NOT EXISTS (SELECT 1 FROM public.valor_financiero value "
            "WHERE value.registro_financiero_id=record.registro_financiero_id "
            "AND value.concepto_financiero_id=concept.concepto_financiero_id "
            "AND (value.valor_numerico IS NOT NULL OR value.valor_texto IS NOT NULL))))"
        )
    )
    op.execute(
        "ALTER TABLE public.registro_financiero ENABLE TRIGGER trg_registro_financiero_preparar"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "registro_financiero",
        "cierre_completo OR sin_actividad",
    )
    op.drop_column("registro_financiero", "cierre_completo", schema="public")
    op.drop_column("registro_financiero", "sin_actividad", schema="public")
