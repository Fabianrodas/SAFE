/** Textos y cambios de las vistas Mes, YTD y MAT. El cálculo viene siempre del servidor. */
import type { FinancialPeriodView } from '@/api/public'
import { formatMesCorto, type Delta } from '@/portal/viz'

export type Vista = FinancialPeriodView['vista']
export type Ventana = FinancialPeriodView['actual']
export type Nota = { texto: string; tono?: 'aviso' }

export const VISTAS: { id: Vista; etiqueta: string }[] = [
  { id: 'MES', etiqueta: 'Mes' },
  { id: 'YTD', etiqueta: 'YTD' },
  { id: 'MAT', etiqueta: 'MAT' },
]

const mesAnio = (iso: string) => `${formatMesCorto(iso)} ${iso.slice(0, 4)}`

/** "nov 2025", "ene–nov 2025" o "dic 2024–nov 2025". */
export function textoRango(desde: string, hasta: string): string {
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return mesAnio(hasta)
  return `${desde.slice(0, 4) === hasta.slice(0, 4) ? formatMesCorto(desde) : mesAnio(desde)}–${mesAnio(hasta)}`
}

/** Periodos en curso, con día: "1–16 dic 2025" o "1 ene–16 dic 2025". */
export function textoRangoDias(desde: string, hasta: string): string {
  const dia = (iso: string) => Number(iso.slice(8, 10))
  const fin = `${dia(hasta)} ${mesAnio(hasta)}`
  if (desde === hasta) return fin
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return `${dia(desde)}–${fin}`
  const inicio = desde.slice(0, 4) === hasta.slice(0, 4) ? formatMesCorto(desde) : mesAnio(desde)
  return `${dia(desde)} ${inicio}–${fin}`
}

function listaMeses(meses: string[]): string {
  const textos = meses.slice(0, 3).map(mesAnio)
  const resto = meses.length - textos.length
  if (resto > 0) return `${textos.join(', ')} y ${resto} más`
  return textos.length > 1 ? `${textos.slice(0, -1).join(', ')} y ${textos[textos.length - 1]}` : textos[0] ?? ''
}

export function textoFaltantes(vista: Vista, ventana: Ventana): string {
  const faltan = ventana.meses_faltantes
  if (vista === 'MES') return `Falta el cierre de ${textoRango(ventana.desde, ventana.hasta)}`
  return `${faltan.length === 1 ? 'Te falta 1 mes' : `Te faltan ${faltan.length} meses`} para ver el ${vista}: ${listaMeses(faltan)}`
}

/** Una sola línea junto al selector: qué se compara o qué falta para poder hacerlo. */
export function notaDe(datos: FinancialPeriodView): Nota {
  const { vista, actual, referencia } = datos
  if (!actual.disponible) return { texto: `${textoFaltantes(vista, actual)}.`, tono: 'aviso' }
  const rango = textoRango(actual.desde, actual.hasta)
  const anterior = textoRango(referencia.desde, referencia.hasta)
  return referencia.disponible
    ? { texto: `${rango} frente a ${anterior}.` }
    : { texto: `${rango}. Sin datos ${vista === 'MES' ? '' : 'completos '}de ${anterior} para comparar.` }
}

/** Comparación elegida a mano: solo avisa qué meses faltan en cada lado. */
export function notaComparacion(datos: FinancialPeriodView): Nota | null {
  const faltas = ([['A', datos.referencia], ['B', datos.actual]] as const)
    .filter(([, ventana]) => !ventana.disponible)
    .map(([lado, ventana]) => `Periodo ${lado}: ${textoFaltantes(datos.vista, ventana)}.`)
  return faltas.length ? { texto: faltas.join(' '), tono: 'aviso' } : null
}

type Monto = FinancialPeriodView['montos'][number]

export function montoDe(datos: FinancialPeriodView | null, codigo: Monto['codigo']): { valor: number | null; delta: Delta | null } {
  const monto = datos?.montos.find((fila) => fila.codigo === codigo)
  return {
    valor: monto?.actual == null ? null : Number(monto.actual),
    delta: monto ? deltaDe(monto.variacion, monto.variacion_porcentual, monto.mejor_si_mayor, datos!.referencia) : null,
  }
}

export function deltaDe(
  variacion: string | null,
  porcentual: string | null,
  mejorSiMayor: boolean | null,
  referencia: { desde: string; hasta: string },
): Delta | null {
  if (variacion === null) return null
  const valor = Number(variacion)
  return {
    valor,
    porcentaje: porcentual === null ? null : Number(porcentual),
    favorable: valor === 0 || mejorSiMayor === null ? null : (valor > 0) === mejorSiMayor,
    referencia: textoRango(referencia.desde, referencia.hasta),
  }
}

/** Conteos en curso: diferencia en unidades contra las mismas fechas del año anterior. */
export function deltaConteo(actual: number, anterior: number | null, referencia: string): Delta | null {
  if (anterior === null) return null
  const valor = actual - anterior
  return { valor, favorable: valor === 0 ? null : valor > 0, referencia }
}
