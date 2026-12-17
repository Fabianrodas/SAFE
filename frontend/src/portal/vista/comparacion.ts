import type { FinancialIndicatorComparison, FinancialPeriodView } from '@/api/public'

/** Indicadores acumulados con la forma de una comparación guardada; sin semáforo ni benchmark. */
export function comparacionDeVista(datos: FinancialPeriodView): FinancialIndicatorComparison {
  const lado = (
    fila: FinancialPeriodView['indicadores'][number],
    valor: string | null,
    estado: FinancialPeriodView['indicadores'][number]['estado_actual'],
    corte: string,
  ) => ({
    valor, semaforo: null, estado_calculo: estado, unidad: fila.unidad,
    version_formula: fila.version_formula, formula: fila.formula,
    umbral_bueno: null, umbral_regular: null, mejor_si_mayor: fila.mejor_si_mayor, fecha_corte: corte,
  })
  return {
    periodo_a: { id: 'a', periodo: datos.referencia.hasta, version: 1 },
    periodo_b: { id: 'b', periodo: datos.actual.hasta, version: 1 },
    indicadores: datos.indicadores.map((fila) => ({
      codigo: fila.codigo, factor: fila.factor, nombre: fila.nombre, unidad: fila.unidad,
      mejor_si_mayor: fila.mejor_si_mayor, comparable: fila.comparable,
      motivo_no_comparable: fila.motivo_no_comparable, variacion: fila.variacion,
      variacion_porcentual: fila.variacion_porcentual, benchmark: null,
      a: lado(fila, fila.anterior, fila.estado_anterior, datos.referencia.hasta),
      b: lado(fila, fila.actual, fila.estado_actual, datos.actual.hasta),
    })),
  }
}
