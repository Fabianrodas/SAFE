// Dueño: Persona A. Pieza compartida del semáforo: color + icono + texto, nunca color solo.
import { cn } from '@/lib/utils'
import type { Semaforo } from '../types'
import { SEMAFORO_META } from '../core/semaforo'

export function SemaforoBadge({ semaforo, texto, className }: { semaforo: Semaforo; texto?: string; className?: string }) {
  const meta = SEMAFORO_META[semaforo]
  const Icono = meta.icono
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold', meta.chip, className)}>
      <Icono className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2.2} />
      {texto ?? meta.texto}
    </span>
  )
}
