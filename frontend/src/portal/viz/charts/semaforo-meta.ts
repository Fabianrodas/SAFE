// Dueño: Persona B. Etiqueta, icono y clases de cada color del semáforo.
import { CircleCheck, CircleDashed, CircleHelp, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { Semaforo } from '../types'

export const SEMAFORO_META: Record<Semaforo, { etiqueta: string; icon: LucideIcon; chip: string; marca: string; zona: string }> = {
  VERDE: { etiqueta: 'Saludable', icon: CircleCheck, chip: 'bg-emerald-soft text-emerald-deep', marca: 'bg-emerald-brand', zona: 'bg-emerald-soft' },
  AMARILLO: { etiqueta: 'Atención', icon: TriangleAlert, chip: 'bg-amber-soft text-amber-deep', marca: 'bg-amber-brand', zona: 'bg-amber-soft' },
  ROJO: { etiqueta: 'Riesgo', icon: OctagonAlert, chip: 'bg-danger-soft text-destructive', marca: 'bg-destructive', zona: 'bg-danger-soft' },
  NO_DISPONIBLE: { etiqueta: 'Sin dato', icon: CircleDashed, chip: 'bg-surface text-ink-500', marca: 'bg-ink-500/40', zona: 'bg-surface' },
  NO_INTERPRETABLE: { etiqueta: 'No interpretable', icon: CircleHelp, chip: 'bg-surface text-ink-500', marca: 'bg-ink-500/40', zona: 'bg-surface' },
}
