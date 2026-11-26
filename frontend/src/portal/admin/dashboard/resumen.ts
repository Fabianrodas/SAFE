import type { AdminDashboardMetrics } from '@/api/public'

type Mes = AdminDashboardMetrics['monthly'][number]

/**
 * Meses del rango elegido sin la cola de meses vacíos del inicio: se deja un solo mes en cero
 * antes del primer movimiento para que la curva acumulada arranque desde cero y se vea el salto.
 * Siempre quedan al menos 2 meses.
 */
export function mesesVisibles(monthly: Mes[], rango: number): Mes[] {
  const recientes = monthly.slice(-rango)
  const primero = recientes.findIndex((m) => m.registrations > 0 || m.subscriptions > 0)
  const desde = primero === -1 ? recientes.length - 2 : Math.min(primero - 1, recientes.length - 2)
  return recientes.slice(Math.max(0, desde))
}

/** Suma corrida: [1, 0, 3] → [1, 1, 4]. */
export function acumular(valores: number[]): number[] {
  let total = 0
  return valores.map((v) => (total += v))
}

export type LecturaResumen = {
  registrosMes: number
  suscripcionesMes: number
  /** Diferencia de registros contra el mes anterior; null si no hay mes anterior. */
  deltaRegistros: number | null
  registrosPeriodo: number
  suscripcionesPeriodo: number
  /** Suscripciones por cada registro del periodo (0–1); null sin registros. */
  conversion: number | null
  /** Mes con más registros; null si no hubo registros. */
  mejorMes: Mes | null
}

/** Las cifras que explican el gráfico: qué pasó este mes y cuánto convierte el periodo. */
export function lecturaResumen(meses: Mes[]): LecturaResumen {
  const ultimo = meses[meses.length - 1]
  const anterior = meses[meses.length - 2]
  const registrosPeriodo = meses.reduce((s, m) => s + m.registrations, 0)
  const suscripcionesPeriodo = meses.reduce((s, m) => s + m.subscriptions, 0)
  const mejor = meses.reduce<Mes | null>((a, m) => (m.registrations > (a?.registrations ?? 0) ? m : a), null)
  return {
    registrosMes: ultimo?.registrations ?? 0,
    suscripcionesMes: ultimo?.subscriptions ?? 0,
    deltaRegistros: ultimo && anterior ? ultimo.registrations - anterior.registrations : null,
    registrosPeriodo,
    suscripcionesPeriodo,
    conversion: registrosPeriodo > 0 ? Math.min(1, suscripcionesPeriodo / registrosPeriodo) : null,
    mejorMes: mejor,
  }
}
