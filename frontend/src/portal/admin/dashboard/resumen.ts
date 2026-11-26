import type { AdminDashboardMetrics } from '@/api/public'

/**
 * Meses del rango elegido, sin los meses vacíos del inicio: una plataforma nueva no debe
 * dibujar once meses en blanco. Siempre deja al menos 2 meses para que haya tendencia.
 */
export function mesesVisibles(monthly: AdminDashboardMetrics['monthly'], rango: number) {
  const recientes = monthly.slice(-rango)
  const primero = recientes.findIndex((m) => m.registrations > 0 || m.subscriptions > 0)
  const desde = primero === -1 ? recientes.length - 2 : Math.min(primero, recientes.length - 2)
  return recientes.slice(Math.max(0, desde))
}
