/** Lecturas derivadas del desempeño mensual: lo que el gráfico afirma en texto. */

export type SerieDesempeno = {
  periodos: string[]
  ingresos: (number | null)[]
  gastos: (number | null)[]
  utilidad: (number | null)[]
  /** Ingresos del mismo mes del año anterior, alineados con `periodos`. */
  ingresosAnioAnterior?: (number | null)[]
}

export type PuntoDesempeno = {
  periodo: string
  ingresos: number | null
  gastos: number | null
  utilidad: number | null
  /** Utilidad / ingresos (0.29 = 29 %). */
  margen: number | null
  /** Cambio de ingresos contra el mismo mes del año anterior (fracción). */
  variacionIngresos: number | null
}

const fin = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

export function puntosDesempeno(s: SerieDesempeno): PuntoDesempeno[] {
  return s.periodos.map((periodo, i) => {
    const ingresos = s.ingresos[i] ?? null
    const previo = s.ingresosAnioAnterior?.[i] ?? null
    const utilidad = s.utilidad[i] ?? null
    return {
      periodo,
      ingresos,
      gastos: s.gastos[i] ?? null,
      utilidad,
      margen: fin(utilidad) && fin(ingresos) && ingresos !== 0 ? utilidad / ingresos : null,
      variacionIngresos: fin(ingresos) && fin(previo) && previo !== 0 ? (ingresos - previo) / Math.abs(previo) : null,
    }
  })
}

export type Lecturas = {
  crecimientoIngresos: number | null
  margenPromedio: number | null
  mejorMes: PuntoDesempeno | null
  peorMes: PuntoDesempeno | null
  /** Gastos crecieron más rápido que ingresos en el periodo. */
  gastosMasRapido: boolean | null
}

export function lecturas(puntos: PuntoDesempeno[]): Lecturas {
  const conIngreso = puntos.filter((p) => fin(p.ingresos))
  const primero = conIngreso[0]
  const ultimo = conIngreso[conIngreso.length - 1]
  const crecimiento = primero && ultimo && primero !== ultimo && primero.ingresos !== 0
    ? (ultimo.ingresos! - primero.ingresos!) / Math.abs(primero.ingresos!)
    : null
  const conGasto = puntos.filter((p) => fin(p.gastos))
  const g0 = conGasto[0]?.gastos
  const g1 = conGasto[conGasto.length - 1]?.gastos
  const crecimientoGastos = fin(g0) && fin(g1) && g0 !== 0 && conGasto.length > 1 ? (g1 - g0) / Math.abs(g0) : null
  const margenes = puntos.filter((p) => fin(p.margen))
  const conUtilidad = puntos.filter((p) => fin(p.utilidad))
  const orden = [...conUtilidad].sort((a, b) => b.utilidad! - a.utilidad!)
  return {
    crecimientoIngresos: crecimiento,
    margenPromedio: margenes.length ? margenes.reduce((s, p) => s + p.margen!, 0) / margenes.length : null,
    mejorMes: orden.length > 1 ? orden[0]! : null,
    peorMes: orden.length > 1 ? orden[orden.length - 1]! : null,
    gastosMasRapido: crecimiento !== null && crecimientoGastos !== null ? crecimientoGastos > crecimiento : null,
  }
}
