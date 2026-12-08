"""Distinguish unavailable and uninterpretable financial calculations."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0044_calculation_status"
down_revision: str | None = "0043_financial_close_quality"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


_UNINTERPRETABLE_WHEN_DENOMINATOR_IS_ZERO = """
UPDATE public.resultado_indicador result
SET estado_calculo='NO_INTERPRETABLE'
FROM public.indicador indicator, public.registro_financiero record
WHERE result.indicador_id=indicator.indicador_id
  AND result.registro_financiero_id=record.registro_financiero_id
  AND result.valor IS NULL
  AND record.cierre_completo IS TRUE
  AND (
    (indicator.codigo IN ('LIQ_01','LIQ_02') AND
      record.cuentas_por_pagar + record.deuda_corto_plazo + record.otros_pasivos_corrientes = 0)
    OR (indicator.codigo IN ('SOL_01','GES_03','REN_01','REN_07','REN_09') AND
      record.efectivo_equivalentes + record.cuentas_por_cobrar + record.inventarios +
      record.otros_activos_corrientes + record.activo_fijo_neto +
      record.otros_activos_no_corrientes = 0)
    OR (indicator.codigo IN ('SOL_02','SOL_07','REN_05','REN_08') AND
      record.capital_social + record.resultados_acumulados <= 0)
    OR (indicator.codigo IN ('SOL_03','GES_02') AND record.activo_fijo_neto = 0)
    OR (indicator.codigo IN ('SOL_04','SOL_05') AND
      record.cuentas_por_pagar + record.deuda_corto_plazo + record.otros_pasivos_corrientes +
      record.deuda_largo_plazo + record.otros_pasivos_no_corrientes = 0)
    OR (indicator.codigo='SOL_06' AND record.gastos_financieros = 0)
    OR (indicator.codigo='GES_01' AND record.cuentas_por_cobrar = 0)
    OR (indicator.codigo IN ('GES_04','GES_06','GES_07','REN_02','REN_03','REN_04') AND
      record.ingresos_operacionales = 0)
  )
"""


_NONPOSITIVE_EQUITY_IS_NOT_A_HEALTHY_RATIO = """
UPDATE public.resultado_indicador result
SET valor=NULL, semaforo='NO_DISPONIBLE', estado_calculo='NO_INTERPRETABLE'
FROM public.indicador indicator, public.registro_financiero record
WHERE result.indicador_id=indicator.indicador_id
  AND result.registro_financiero_id=record.registro_financiero_id
  AND result.valor IS NOT NULL
  AND record.cierre_completo IS TRUE
  AND indicator.codigo IN ('SOL_02','SOL_07','REN_05','REN_08')
  AND record.capital_social + record.resultados_acumulados <= 0
"""


def upgrade() -> None:
    op.add_column(
        "resultado_indicador",
        sa.Column(
            "estado_calculo",
            sa.String(length=20),
            server_default=sa.text("'SIN_DATO'"),
            nullable=False,
        ),
        schema="public",
    )
    op.execute(
        "ALTER TABLE public.resultado_indicador DISABLE TRIGGER trg_resultado_indicador_no_update"
    )
    op.execute(
        "UPDATE public.resultado_indicador SET estado_calculo='CALCULADO' WHERE valor IS NOT NULL"
    )
    op.execute(_UNINTERPRETABLE_WHEN_DENOMINATOR_IS_ZERO)
    # Older versions could persist a negative equity ratio as a valid value.
    # Keep the formula snapshot, but remove a number that could mislead the
    # company into reading a negative-equity ROE/solvency ratio as healthy.
    op.execute(_NONPOSITIVE_EQUITY_IS_NOT_A_HEALTHY_RATIO)
    op.execute(
        "ALTER TABLE public.resultado_indicador ENABLE TRIGGER trg_resultado_indicador_no_update"
    )
    op.create_check_constraint(
        "calculation_status",
        "resultado_indicador",
        "(estado_calculo='CALCULADO' AND valor IS NOT NULL) OR "
        "(estado_calculo IN ('SIN_DATO','NO_INTERPRETABLE') AND valor IS NULL)",
        schema="public",
    )
    op.execute(
        "UPDATE public.indicador "
        "SET formula='CUENTAS_COBRAR * 30 / INGRESOS_OPERACIONALES', "
        "version_formula='2.0' "
        "WHERE codigo='GES_04' AND formula='CUENTAS_COBRAR * 365 / INGRESOS_OPERACIONALES' "
        "AND version_formula='1.0'"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "resultado_indicador",
        "estado_calculo <> 'SIN_DATO'",
    )
    op.execute(
        "UPDATE public.indicador "
        "SET formula='CUENTAS_COBRAR * 365 / INGRESOS_OPERACIONALES', "
        "version_formula='1.0' "
        "WHERE codigo='GES_04' AND formula='CUENTAS_COBRAR * 30 / INGRESOS_OPERACIONALES' "
        "AND version_formula='2.0'"
    )
    op.drop_constraint(
        "calculation_status",
        "resultado_indicador",
        schema="public",
        type_="check",
    )
    op.drop_column("resultado_indicador", "estado_calculo", schema="public")
