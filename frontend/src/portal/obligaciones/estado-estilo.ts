import type { EstadoObligacion } from '@/portal/types'

export const ESTADO_OBLIGACION_LABEL: Record<EstadoObligacion, string> = {
  PENDIENTE: 'Pendiente',
  PROXIMA: 'Próxima',
  VENCIDA: 'Vencida',
  CUMPLIDA: 'Cumplida',
  NO_APLICA: 'No aplica',
}

// Colores propios de este módulo (no reusar Tono/TONE_BADGE_CLASSES): el mockup pinta
// "Cumplida" en navy, no emerald — ver leyenda del calendario en el spec de Fase 5.
// Tonos con transparencia para que se lean igual en modo claro y oscuro.
export const ESTADO_OBLIGACION_BADGE: Record<EstadoObligacion, string> = {
  CUMPLIDA: 'bg-navy-500/12 text-navy-700 dark:text-navy-100',
  PROXIMA: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  VENCIDA: 'bg-destructive/12 text-destructive',
  PENDIENTE: 'bg-surface text-ink-700',
  NO_APLICA: 'bg-surface text-ink-500',
}

export const ESTADO_OBLIGACION_SWATCH: Record<EstadoObligacion, string> = {
  CUMPLIDA: 'bg-navy-500/12 border-navy-600',
  PROXIMA: 'bg-amber-brand/15 border-amber-brand',
  VENCIDA: 'bg-destructive/12 border-destructive',
  PENDIENTE: 'bg-surface border-line',
  NO_APLICA: 'bg-surface border-line',
}

export const ESTADO_OBLIGACION_DOT: Record<EstadoObligacion, string> = {
  CUMPLIDA: 'bg-navy-500',
  PROXIMA: 'bg-amber-brand',
  VENCIDA: 'bg-destructive',
  PENDIENTE: 'bg-ink-500',
  NO_APLICA: 'bg-line',
}
