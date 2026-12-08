import type { CashMovementItem } from '@/api/public'

export function fechaVisible(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)))
}

export function formatUsd(value: string | number): string {
  const amount = typeof value === 'number' ? value : Number(value)
  return new Intl.NumberFormat('es-EC', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)
}

export function labelEstado(state: CashMovementItem['estado']): string {
  const labels: Record<CashMovementItem['estado'], string> = {
    PROGRAMADO: 'Programado', PARCIAL: 'Parcial', EJECUTADO: 'Ejecutado',
    VENCIDO: 'Vencido', CANCELADO: 'Cancelado',
  }
  return labels[state]
}
