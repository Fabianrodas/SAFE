/** Adaptadores de registros financieros a los props de `@/portal/viz` (Persona C). */
import type { RegistroFinanciero } from '@/portal/types'
import type { Delta, WaterfallPaso } from '@/portal/viz'
import { activoCorriente, pasivoCorriente, utilidadNeta } from './calculo'
import { periodoEsElegible } from './formato'

/** Cierres vigentes, del más reciente al más antiguo y con una sola versión por mes. */
export function vigentesPorPeriodo(registros: RegistroFinanciero[]): RegistroFinanciero[] {
  const porPeriodo = new Map<string, RegistroFinanciero>()
  for (const registro of registros) {
    if (
      registro.estado !== 'VIGENTE'
      || registro.cierreCompleto === false
      || !periodoEsElegible(registro.periodo, registro.periodoCerrado)
    ) continue
    const anterior = porPeriodo.get(registro.periodo)
    if (!anterior || registro.version > anterior.version) porPeriodo.set(registro.periodo, registro)
  }
  return [...porPeriodo.values()].sort((a, b) => b.periodo.localeCompare(a.periodo))
}

/** Periodos vigentes, del más antiguo al más reciente (uno por mes). */
export function vigentesOrdenados(registros: RegistroFinanciero[]): RegistroFinanciero[] {
  return vigentesPorPeriodo(registros).reverse()
}

/** De los ingresos a la utilidad neta del periodo. */
export function pasosCascada(r: RegistroFinanciero): WaterfallPaso[] {
  const pasos: WaterfallPaso[] = [{ id: 'ingresos', etiqueta: 'Ingresos', valor: r.ingresosOperacionales, tipo: 'inicio' }]
  if (r.otrosIngresos > 0) pasos.push({ id: 'otros-ingresos', etiqueta: 'Otros ingresos', valor: r.otrosIngresos, tipo: 'suma' })
  const operativos = r.gastosAdministracion + r.gastosVentas + r.otrosGastosOperacionales
  const restas: [string, string, number][] = [
    ['costo', 'Costo de ventas', r.costoVentas],
    ['operativos', 'Gastos operativos', operativos],
    ['financieros', 'Gastos financieros', r.gastosFinancieros],
    ['impuesto', 'Impuesto a la renta', r.impuestoRenta],
  ]
  for (const [id, etiqueta, valor] of restas) if (valor !== 0) pasos.push({ id, etiqueta, valor, tipo: 'resta' })
  pasos.push({ id: 'utilidad', etiqueta: 'Utilidad neta', valor: utilidadNeta(r), tipo: 'total' })
  return pasos
}

export const capitalTrabajo = (r: RegistroFinanciero) => activoCorriente(r) - pasivoCorriente(r)

/** Cambio contra el periodo anterior; más es mejor en los tres KPI de esta pantalla. */
export function deltaContra(actual: number, anterior: number | undefined): Delta | null {
  if (anterior === undefined) return null
  const valor = actual - anterior
  return { valor, favorable: valor === 0 ? null : valor > 0 }
}
