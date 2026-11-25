/**
 * Escalas compartidas (dueña: Persona A).
 *
 * Regla de dominio Y (dataviz):
 *  - barras: siempre incluye el cero, porque la longitud codifica el valor;
 *  - línea y área: se ajusta al rango de los datos con un margen, porque la
 *    pendiente es lo que comunica. Un eje desde $0 aplana +13 % de ingresos (H16).
 */
import { scaleBand, scaleLinear, scalePoint } from 'd3-scale'

export type FormaGrafico = 'linea' | 'area' | 'barras'

export type Margen = { arriba: number; derecha: number; abajo: number; izquierda: number }

export const MARGEN_POR_DEFECTO: Margen = { arriba: 12, derecha: 16, abajo: 28, izquierda: 56 }

/** Dominio Y según la forma del gráfico. Ignora null, NaN e Infinity. */
export function dominioY(valores: (number | null)[], forma: FormaGrafico): [number, number] {
  const finitos = valores.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (finitos.length === 0) return [0, 1]
  let min = Math.min(...finitos)
  let max = Math.max(...finitos)

  if (forma === 'barras') {
    return [Math.min(0, min), Math.max(0, max) === 0 && min === 0 ? 1 : Math.max(0, max)]
  }

  if (min === max) {
    const holgura = min === 0 ? 1 : Math.abs(min) * 0.1
    return [min - holgura, max + holgura]
  }
  const margen = (max - min) * 0.15
  // No cruzar el cero solo por el margen: un valor positivo no debe sugerir negativos.
  min = min >= 0 ? Math.max(0, min - margen) : min - margen
  max = max <= 0 ? Math.min(0, max + margen) : max + margen
  return [min, max]
}

export type EscalasGrafico = {
  anchoInterno: number
  altoInterno: number
  /** Posición horizontal del centro de cada categoría. */
  x: (categoria: string) => number
  /** Ancho de banda: > 0 solo en barras. */
  anchoBanda: number
  y: (valor: number) => number
  ticksY: number[]
}

export function crearEscalas({
  ancho,
  alto,
  categorias,
  valores,
  forma,
  margen = MARGEN_POR_DEFECTO,
  numTicks = 4,
}: {
  ancho: number
  alto: number
  categorias: string[]
  valores: (number | null)[]
  forma: FormaGrafico
  margen?: Margen
  numTicks?: number
}): EscalasGrafico {
  const anchoInterno = Math.max(0, ancho - margen.izquierda - margen.derecha)
  const altoInterno = Math.max(0, alto - margen.arriba - margen.abajo)

  const y = scaleLinear().domain(dominioY(valores, forma)).range([altoInterno, 0]).nice(numTicks)

  if (forma === 'barras') {
    const banda = scaleBand<string>().domain(categorias).range([0, anchoInterno]).paddingInner(0.32).paddingOuter(0.16)
    return {
      anchoInterno,
      altoInterno,
      x: (categoria) => (banda(categoria) ?? 0) + banda.bandwidth() / 2,
      anchoBanda: banda.bandwidth(),
      y: (valor) => y(valor),
      ticksY: y.ticks(numTicks),
    }
  }

  const punto = scalePoint<string>().domain(categorias).range([0, anchoInterno]).padding(0)
  return {
    anchoInterno,
    altoInterno,
    x: (categoria) => punto(categoria) ?? 0,
    anchoBanda: 0,
    y: (valor) => y(valor),
    ticksY: y.ticks(numTicks),
  }
}
