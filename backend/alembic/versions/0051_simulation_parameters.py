"""Track effective labor parameters and employee tenure in simulation snapshots."""

from collections.abc import Sequence

from alembic import op

revision: str = "0051_simulation_parameters"
down_revision: str | None = "0050_obligation_amount_trace"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.simulation_parameters_migration_backup ("
        "table_name text NOT NULL, record_id uuid NOT NULL, row_data jsonb NOT NULL, "
        "PRIMARY KEY (table_name,record_id))"
    )
    op.execute(
        "ALTER TABLE public.simulacion ADD COLUMN parametros_snapshot jsonb "
        "NOT NULL DEFAULT '[]'::jsonb"
    )
    op.execute(
        "ALTER TABLE public.simulacion ADD COLUMN periodo_base_snapshot date, "
        "ADD COLUMN version_base_snapshot integer, "
        "ADD CONSTRAINT ck_simulacion_version_base_positive "
        "CHECK (version_base_snapshot IS NULL OR version_base_snapshot > 0)"
    )
    op.create_check_constraint(
        "ck_simulacion_parametros_snapshot_array",
        "simulacion",
        "jsonb_typeof(parametros_snapshot) = 'array'",
        schema="public",
    )
    op.execute(
        """
        WITH inserted AS (
            INSERT INTO public.parametro_normativo
                (parametro_normativo_id,codigo,nombre,categoria,descripcion,tipo_valor,valor,
                 unidad,fuente,vigente_desde,vigente_hasta,activo)
            SELECT '5b9c8c5a-3058-4f12-9e5a-2026a4820001'::uuid,'SIM_SBU_ECUADOR',
                   'Salario básico unificado',
                   CAST('LABORAL' AS public.categoria_parametro_normativo_enum),
                   'Salario básico unificado nacional para el año 2026.','MONTO','482'::jsonb,
                   'USD','https://www.trabajo.gob.ec/wp-content/uploads/downloads/2026/01/'
                   'ACUERDO-MINISTERIAL-MDT-2025-195.pdf#page=3',
                   DATE '2026-01-01',DATE '2026-12-31',true
            WHERE NOT EXISTS (
                SELECT 1 FROM public.parametro_normativo
                WHERE codigo='SIM_SBU_ECUADOR' AND vigente_desde=DATE '2026-01-01'
                  AND vigente_hasta=DATE '2026-12-31'
            ) AND NOT EXISTS (
                SELECT 1 FROM public.parametro_normativo
                WHERE parametro_normativo_id='5b9c8c5a-3058-4f12-9e5a-2026a4820001'::uuid
            )
            RETURNING parametro_normativo_id
        )
        INSERT INTO public.simulation_parameters_migration_backup(table_name,record_id,row_data)
        SELECT 'seed', parametro_normativo_id, '{}'::jsonb FROM inserted
        """
    )
    op.execute(
        """
        INSERT INTO public.simulation_parameters_migration_backup(table_name,record_id,row_data)
        SELECT 'variable', variable_escenario_id, to_jsonb(variable)
        FROM public.variable_escenario variable
        JOIN public.escenario_simulacion scenario USING (escenario_id)
        WHERE scenario.codigo='CONTRATACION_PERSONAL'
          AND variable.codigo IN ('porcentajeFondosReserva','salarioMensual','antiguedadMeses')
        """
    )
    op.execute(
        """
        INSERT INTO public.simulation_parameters_migration_backup(table_name,record_id,row_data)
        SELECT 'result', resultado_escenario_id, to_jsonb(result)
        FROM public.resultado_escenario result
        JOIN public.escenario_simulacion scenario USING (escenario_id)
        WHERE scenario.codigo='CONTRATACION_PERSONAL'
          AND result.codigo IN ('COSTO_MENSUAL_CONTRATACION','COSTO_TOTAL','IMPACTO_NETO')
        """
    )
    op.execute(  # noqa: S608 - interpolated formulas are fixed migration constants.
        """
        DO $$
        DECLARE
            v_scenario_id uuid;
        BEGIN
            SELECT escenario_id INTO v_scenario_id
            FROM public.escenario_simulacion
            WHERE codigo='CONTRATACION_PERSONAL';

            IF v_scenario_id IS NOT NULL THEN
                UPDATE public.variable_escenario
                SET activo=false
                WHERE escenario_id=v_scenario_id AND codigo='porcentajeFondosReserva';

                UPDATE public.variable_escenario
                SET valor_minimo=0,
                    descripcion='Se usa el sueldo básico vigente como piso referencial; '
                        'ciertos cargos pueden tener un mínimo sectorial mayor.'
                WHERE escenario_id=v_scenario_id AND codigo='salarioMensual';

                UPDATE public.variable_escenario
                SET activo=false
                WHERE escenario_id=v_scenario_id AND codigo='antiguedadMeses';

                UPDATE public.resultado_escenario
                SET formula=CASE codigo
                        WHEN 'COSTO_MENSUAL_CONTRATACION' THEN
                            '(salarioMensual * 1.1115 + salarioMensual / 12 + SBU_VIGENTE / 12 '
                            '+ salarioMensual * FONDO_RESERVA_PCT / 100 '
                            '* MESES_FONDO_RESERVA / mesesSimular + otrosBeneficios)'
                        WHEN 'COSTO_TOTAL' THEN
                            '(salarioMensual * 1.1115 + salarioMensual / 12 + SBU_VIGENTE / 12 '
                            '+ otrosBeneficios) * numeroContrataciones * mesesSimular '
                            '+ salarioMensual * FONDO_RESERVA_PCT / 100 '
                            '* MESES_FONDO_RESERVA * numeroContrataciones + costoReclutamiento'
                        WHEN 'IMPACTO_NETO' THEN
                            '(numeroContrataciones * ingresoAdicionalEsperado '
                            '* (mesesSimular - (mesesProductividadPlena - 1) / 2)) '
                            '- ((salarioMensual * 1.1115 + salarioMensual / 12 + '
                            'SBU_VIGENTE / 12 + otrosBeneficios) * numeroContrataciones '
                            '* mesesSimular + salarioMensual * FONDO_RESERVA_PCT / 100 '
                            '* MESES_FONDO_RESERVA * numeroContrataciones + costoReclutamiento)'
                        ELSE formula
                    END,
                    formula_validada=true,
                    version_formula=version_formula+1
                WHERE escenario_id=v_scenario_id
                    AND codigo IN (
                        'COSTO_MENSUAL_CONTRATACION','COSTO_TOTAL','IMPACTO_NETO'
                    );

                UPDATE public.resultado_escenario
                SET descripcion=CASE codigo
                        WHEN 'COSTO_MENSUAL_CONTRATACION' THEN
                            'Costo promedio mensual por persona contratada durante el periodo; '
                            'distribuye los fondos de reserva solo entre los meses en que aplican.'
                        WHEN 'COSTO_TOTAL' THEN
                            'Suma el sueldo, los aportes, los décimos, los beneficios y los fondos '
                            'de reserva que correspondan durante todo el periodo.'
                        ELSE descripcion
                    END
                WHERE escenario_id=v_scenario_id
                    AND codigo IN ('COSTO_MENSUAL_CONTRATACION','COSTO_TOTAL');
            END IF;
        END $$
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM public.simulacion
                WHERE parametros_snapshot <> '[]'::jsonb
                   OR periodo_base_snapshot IS NOT NULL
                   OR version_base_snapshot IS NOT NULL
            ) THEN
                RAISE EXCEPTION 'No se puede retirar la trazabilidad de parámetros ya utilizada.';
            END IF;
        END $$
        """
    )
    op.execute(
        """
        UPDATE public.variable_escenario variable SET
            activo=(backup.row_data->>'activo')::boolean,
            valor_minimo=NULLIF(backup.row_data->>'valor_minimo','')::numeric,
            descripcion=backup.row_data->>'descripcion'
        FROM public.simulation_parameters_migration_backup backup
        WHERE backup.table_name='variable'
          AND backup.record_id=variable.variable_escenario_id
        """
    )
    op.execute(
        """
        UPDATE public.resultado_escenario result SET
            formula=backup.row_data->>'formula',
            formula_validada=(backup.row_data->>'formula_validada')::boolean,
            version_formula=(backup.row_data->>'version_formula')::integer,
            descripcion=backup.row_data->>'descripcion'
        FROM public.simulation_parameters_migration_backup backup
        WHERE backup.table_name='result'
          AND backup.record_id=result.resultado_escenario_id
        """
    )
    op.execute(
        """
        DELETE FROM public.parametro_normativo parameter
        USING public.simulation_parameters_migration_backup backup
        WHERE backup.table_name='seed'
          AND backup.record_id=parameter.parametro_normativo_id
        """
    )
    op.drop_table("simulation_parameters_migration_backup", schema="public")
    op.drop_constraint(
        "ck_simulacion_parametros_snapshot_array", "simulacion", schema="public", type_="check"
    )
    op.drop_column("simulacion", "version_base_snapshot", schema="public")
    op.drop_column("simulacion", "periodo_base_snapshot", schema="public")
    op.drop_column("simulacion", "parametros_snapshot", schema="public")
