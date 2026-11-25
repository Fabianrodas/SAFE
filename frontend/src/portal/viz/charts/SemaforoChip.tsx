// Dueño: Persona B. Semáforo siempre con icono y texto, nunca solo color.
import { cn } from '@/lib/utils'
import type { Semaforo } from '../types'
import { SEMAFORO_META } from './semaforo-meta'

export function SemaforoChip({ semaforo, className }: { semaforo: Semaforo; className?: string }) {
  const meta = SEMAFORO_META[semaforo]
  const Icon = meta.icon
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold', meta.chip, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {meta.etiqueta}
    </span>
  )
}
