// Dueño: Persona C. Lógica pura de WaterfallChart, ObligacionesTimeline y UsageMeter (con tests).
import type { WaterfallPaso } from '../types'

export type Tramo = WaterfallPaso & { desde: number; hasta: number }

/** Posición de cada barra de la cascada. `resta` siempre baja, sin importar el signo del valor. */
export function tramosCascada(pasos: WaterfallPaso[]): Tramo[] {
  let acumulado = 0
  return pasos.map((p) => {
    if (p.tipo === 'inicio' || p.tipo === 'total') {
      acumulado = p.tipo === 'inicio' ? p.valor : acumulado
      const valor = p.tipo === 'total' ? acumulado : p.valor
      return { ...p, valor, desde: 0, hasta: valor }
    }
    const delta = p.tipo === 'suma' ? Math.abs(p.valor) : -Math.abs(p.valor)
    const desde = acumulado
    acumulado += delta
    return { ...p, desde, hasta: acumulado }
  })
}

const DIA_MS = 86_400_000

function fechaUTC(iso: string): number {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return Date.UTC(a, m - 1, d)
}

/** Días enteros de `hoy` a `fecha` (negativo = ya pasó). Sin zona horaria: solo fechas. */
export function diasHasta(hoy: string, fecha: string): number {
  return Math.round((fechaUTC(fecha) - fechaUTC(hoy)) / DIA_MS)
}

export function textoDias(dias: number): string {
  if (dias === 0) return 'Vence hoy'
  if (dias === 1) return 'Vence mañana'
  if (dias > 1) return `En ${dias} días`
  return dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días`
}

/** Nivel de un medidor de uso: normal < 80 %, cerca del límite hasta 100 %, excedido después. */
export function nivelUso(usado: number, limite: number | null): 'ilimitado' | 'normal' | 'cerca' | 'excedido' {
  if (limite === null) return 'ilimitado'
  if (limite <= 0) return usado > 0 ? 'excedido' : 'normal'
  const r = usado / limite
  return r > 1 ? 'excedido' : r >= 0.8 ? 'cerca' : 'normal'
}
