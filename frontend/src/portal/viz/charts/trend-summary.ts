import type { TrendSerie, UnidadValor } from '../types'
import { formatMesLargo, formatValor } from '../format'

export type Punto = { i: number; v: number }

export function puntosDe(serie: TrendSerie): Punto[] {
  return serie.valores
    .map((v, i) => ({ i, v }))
    .filter((p): p is Punto => typeof p.v === 'number' && Number.isFinite(p.v))
}

/** Frase con el hallazgo de la primera serie, para lectores de pantalla y el título accesible. */
export function resumirTendencia(serie: TrendSerie | undefined, periodos: string[], unidad: UnidadValor): string | undefined {
  if (!serie) return undefined
  const puntos = puntosDe(serie)
  if (puntos.length < 2) return undefined
  const primero = puntos[0]!
  const ultimo = puntos[puntos.length - 1]!
  const cambio = primero.v !== 0 ? ` (${ultimo.v >= primero.v ? '+' : '−'}${Math.abs(Math.round(((ultimo.v - primero.v) / Math.abs(primero.v)) * 100))} %)` : ''
  return `${serie.nombre} pasó de ${formatValor(primero.v, unidad)} en ${formatMesLargo(periodos[primero.i]!)} a ${formatValor(ultimo.v, unidad)} en ${formatMesLargo(periodos[ultimo.i]!)}${cambio}.`
}

