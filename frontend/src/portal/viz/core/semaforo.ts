// Dueño: Persona A. Metadatos del semáforo: color + icono + texto, nunca color solo.
import { CircleCheck, CircleHelp, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { Semaforo } from '../types'

export const SEMAFORO_META: Record<Semaforo, { texto: string; icono: LucideIcon; chip: string; solido: string; tinta: string }> = {
  VERDE: { texto: 'Saludable', icono: CircleCheck, chip: 'bg-emerald-soft text-emerald-deep', solido: 'bg-emerald-brand', tinta: 'text-emerald-deep' },
  AMARILLO: { texto: 'Atención', icono: TriangleAlert, chip: 'bg-amber-soft text-amber-deep', solido: 'bg-amber-brand', tinta: 'text-amber-deep' },
  ROJO: { texto: 'En riesgo', icono: OctagonAlert, chip: 'bg-danger-soft text-destructive', solido: 'bg-destructive', tinta: 'text-destructive' },
  NO_DISPONIBLE: { texto: 'Sin dato', icono: CircleHelp, chip: 'bg-surface text-ink-700', solido: 'bg-ink-500/40', tinta: 'text-ink-500' },
  NO_INTERPRETABLE: { texto: 'No interpretable', icono: CircleHelp, chip: 'bg-surface text-ink-700', solido: 'bg-ink-500/40', tinta: 'text-ink-500' },
}

/** Normaliza el semáforo que llega de la API (puede ser null o un texto inesperado). */
export function aSemaforo(valor: string | null | undefined): Semaforo {
  return valor === 'VERDE' || valor === 'AMARILLO' || valor === 'ROJO' || valor === 'NO_INTERPRETABLE'
    ? valor
    : 'NO_DISPONIBLE'
}
