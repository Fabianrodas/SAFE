/** Adaptadores de registros financieros a los props de `@/portal/viz` (Persona C). */
import type { RegistroFinanciero } from '@/portal/types'
import type { Ventana } from '@/portal/vista/periodos'
import type { WaterfallPaso } from '@/portal/viz'
import { activoCorriente, pasivoCorriente, utilidadNeta } from './calculo'
import { periodoEsElegible } from './formato'
import { registroDesdeBorrador } from './wizard-steps'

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

/** Acumulado del servidor con la forma de un registro, para reutilizar cascada y tablas. */
export function registroDeVentana(ventana: Ventana): RegistroFinanciero {
  return registroDesdeBorrador({
    id: `${ventana.desde}:${ventana.hasta}`,
    periodo: ventana.hasta,
    version: 1,
    estado: 'VIGENTE',
    observaciones: null,
    valores: ventana.valores,
  })
}

/** Cierre con el que se compara por defecto: un año antes o, si no existe, el anterior. */
export function cierreDeReferencia(vigentes: RegistroFinanciero[]): RegistroFinanciero | undefined {
  const ultimo = vigentes[0]
  if (!ultimo) return undefined
  const anioAntes = `${Number(ultimo.periodo.slice(0, 4)) - 1}${ultimo.periodo.slice(4)}`
  return vigentes.find((r) => r.periodo === anioAntes) ?? vigentes[1] ?? ultimo
}
