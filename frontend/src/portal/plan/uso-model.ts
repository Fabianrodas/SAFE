/** Uso del plan y pagos agrupados por mes para los medidores y barras de Plan (Persona C). */
import type { PaymentHistoryRecord } from '@/api/public'

/** Simulaciones creadas en el mes de `hoy` (YYYY-MM). */
export function simulacionesDelMes(fechas: string[], hoy: Date): number {
  const mes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`
  return fechas.filter((f) => f.slice(0, 7) === mes).length
}

/** Pagos aprobados sumados por mes, del más antiguo al más reciente (últimos `meses`). */
export function pagosPorMes(pagos: PaymentHistoryRecord[], meses = 12): { periodos: string[]; montos: number[] } {
  const porMes = new Map<string, number>()
  for (const p of pagos) {
    if (p.estado !== 'APROBADO') continue
    const mes = `${(p.fecha_confirmacion ?? p.fecha_intento).slice(0, 7)}-01`
    porMes.set(mes, (porMes.get(mes) ?? 0) + Number(p.monto))
  }
  const periodos = [...porMes.keys()].sort().slice(-meses)
  return { periodos, montos: periodos.map((m) => porMes.get(m) ?? 0) }
}

/** Límite numérico del catálogo: >= 999 significa ilimitado (null). */
export function limiteDe(valor: number | undefined): number | null | undefined {
  if (valor === undefined) return undefined
  return valor >= 999 ? null : valor
}
