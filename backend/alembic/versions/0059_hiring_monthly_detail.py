"""Monthly hiring calculation: options, reserved formulas and stored detail."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0059_hiring_monthly_detail"
down_revision: str | None = "0058_collab_notification_dedupe"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# code, name, unit, minimum, maximum, order, description
NEW_VARIABLES = (
    (
        "aporteAsumidoEmpresa",
        "Aporte personal al IESS (9,45 %)",
        0,
        1,
        20,
        "Elige si se descuenta del sueldo del colaborador o si lo paga la empresa.",
    ),
    (
        "decimosAcumulados",
        "Pago de los décimos",
        0,
        1,
        21,
        "Por regla general se pagan cada mes; el colaborador puede pedir que se acumulen.",
    ),
    (
        "inicioEnMeses",
        "Mes de ingreso",
        1,
        12,
        22,
        "Define en qué meses caen los décimos acumulados y las utilidades.",
    ),
    (
        "mesesTrabajadosAntes",
        "Meses que ya trabajaron antes en tu empresa",
        0,
        600,
        23,
        "Ese tiempo se suma y adelanta los fondos de reserva. Deja 0 si son personas nuevas.",
    ),
    (
        "reparteUtilidades",
        "¿Tu empresa reparte utilidades?",
        0,
        1,
        24,
        "Se estima el 15 % de la ganancia adicional que generen las contrataciones.",
    ),
)
MONTH_UNITS = {"inicioEnMeses", "mesesTrabajadosAntes"}

# result code, reserved formula, description
RESULTS = (
    (
        "COSTO_MENSUAL_CONTRATACION",
        "COSTO_MENSUAL_CALCULADO",
        "Costo laboral promedio al mes por persona, sin reclutamiento ni utilidades.",
    ),
    (
        "COSTO_TOTAL",
        "COSTO_TOTAL_CALCULADO",
        "Suma de todos los rubros generados durante el periodo, mes a mes.",
    ),
    (
        "INGRESO_ADICIONAL",
        "INGRESO_CALCULADO",
        "Ingreso esperado, que sube de forma pareja hasta la productividad plena.",
    ),
    (
        "IMPACTO_NETO",
        "IMPACTO_CALCULADO",
        "Ingreso adicional menos el costo total del periodo.",
    ),
)

_SCENARIO = (
    "(SELECT escenario_id FROM public.escenario_simulacion WHERE codigo='CONTRATACION_PERSONAL')"
)


def upgrade() -> None:
    connection = op.get_bind()
    op.execute("ALTER TABLE public.simulacion ADD COLUMN detalle_mensual_snapshot jsonb")
    op.execute(
        "CREATE TABLE public.hiring_detail_migration_backup ("
        "table_name text NOT NULL, record_id uuid NOT NULL, row_data jsonb NOT NULL, "
        "PRIMARY KEY (table_name,record_id))"
    )
    op.execute(
        "INSERT INTO public.hiring_detail_migration_backup "  # noqa: S608 - fixed constant
        "SELECT 'variable',variable_escenario_id,to_jsonb(v) FROM public.variable_escenario v "
        f"WHERE escenario_id={_SCENARIO} AND codigo='mesesSimular'"
    )
    op.execute(
        "INSERT INTO public.hiring_detail_migration_backup "  # noqa: S608 - fixed constant
        "SELECT 'result',resultado_escenario_id,to_jsonb(r) FROM public.resultado_escenario r "
        f"WHERE escenario_id={_SCENARIO} AND codigo IN "
        "('COSTO_MENSUAL_CONTRATACION','COSTO_TOTAL','INGRESO_ADICIONAL','IMPACTO_NETO')"
    )
    op.execute(
        "UPDATE public.variable_escenario SET valor_maximo=36,"  # noqa: S608 - fixed constant
        "descripcion='De 12 a 36 meses. Los fondos de reserva empiezan en el mes 13.' "
        f"WHERE escenario_id={_SCENARIO} AND codigo='mesesSimular'"
    )
    for code, name, minimum, maximum, order, description in NEW_VARIABLES:
        connection.execute(
            sa.text(
                "WITH inserted AS ("  # noqa: S608 - fixed constant
                "INSERT INTO public.variable_escenario (variable_escenario_id,escenario_id,codigo,"
                "nombre,descripcion,tipo_dato,unidad,valor_minimo,valor_maximo,obligatoria,"
                "orden_visualizacion,activo) "
                "SELECT gen_random_uuid(),scenario.escenario_id,CAST(:code AS varchar),"
                ":name,:description,"
                "CAST('NUMERO' AS public.tipo_variable_escenario_enum),:unit,:minimum,:maximum,"
                "true,:position,true FROM public.escenario_simulacion scenario "
                "WHERE scenario.codigo='CONTRATACION_PERSONAL' AND NOT EXISTS ("
                "SELECT 1 FROM public.variable_escenario v "
                "WHERE v.escenario_id=scenario.escenario_id AND v.codigo=CAST(:code AS varchar)) "
                "RETURNING variable_escenario_id) "
                "INSERT INTO public.hiring_detail_migration_backup "
                "SELECT 'new_variable',variable_escenario_id,'{}'::jsonb FROM inserted"
            ),
            {
                "code": code,
                "name": name,
                "description": description,
                "unit": "meses" if code in MONTH_UNITS else None,
                "minimum": minimum,
                "maximum": maximum,
                "position": order,
            },
        )
    for code, formula, description in RESULTS:
        connection.execute(
            sa.text(
                "UPDATE public.resultado_escenario SET formula=:formula,"  # noqa: S608
                "descripcion=:description,formula_validada=true,"
                "version_formula=version_formula+1 "
                f"WHERE escenario_id={_SCENARIO} AND codigo=:code"
            ),
            {"formula": formula, "description": description, "code": code},
        )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM public.simulacion WHERE detalle_mensual_snapshot IS NOT NULL
            ) THEN
                RAISE EXCEPTION 'No se puede retirar la trazabilidad del detalle ya utilizado.';
            END IF;
        END $$
        """
    )
    op.execute(
        """
        UPDATE public.resultado_escenario result SET
            formula=backup.row_data->>'formula',
            descripcion=backup.row_data->>'descripcion',
            formula_validada=(backup.row_data->>'formula_validada')::boolean,
            version_formula=(backup.row_data->>'version_formula')::integer
        FROM public.hiring_detail_migration_backup backup
        WHERE backup.table_name='result' AND backup.record_id=result.resultado_escenario_id
        """
    )
    op.execute(
        """
        UPDATE public.variable_escenario variable SET
            valor_maximo=NULLIF(backup.row_data->>'valor_maximo','')::numeric,
            descripcion=backup.row_data->>'descripcion'
        FROM public.hiring_detail_migration_backup backup
        WHERE backup.table_name='variable' AND backup.record_id=variable.variable_escenario_id
        """
    )
    op.execute(
        "DELETE FROM public.variable_escenario variable "
        "USING public.hiring_detail_migration_backup backup "
        "WHERE backup.table_name='new_variable' "
        "AND backup.record_id=variable.variable_escenario_id"
    )
    op.execute("DROP TABLE public.hiring_detail_migration_backup")
    op.execute("ALTER TABLE public.simulacion DROP COLUMN detalle_mensual_snapshot")
