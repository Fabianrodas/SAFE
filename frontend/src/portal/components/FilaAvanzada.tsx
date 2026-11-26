import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * Fila de opción avanzada (descargar datos, eliminar cuenta) en Configuración de las tres personas:
 * ícono, título y descripción a la izquierda; la acción a la derecha. `peligro` la tiñe de rojo.
 */
export function FilaAvanzada({ icono: Icono, titulo, descripcion, peligro = false, children }: {
  icono: LucideIcon
  titulo: string
  descripcion: string
  peligro?: boolean
  children: ReactNode
}) {
  return (
    <div className={`grid grid-cols-1 gap-3 px-4.5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center md:gap-6 ${peligro ? 'bg-danger-soft/40' : ''}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${peligro ? 'bg-danger-soft text-destructive' : 'bg-navy-100 text-navy-700'}`}>
          <Icono className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className={`text-[14px] font-semibold ${peligro ? 'text-destructive' : 'text-ink-900'}`}>{titulo}</h3>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-500">{descripcion}</p>
        </div>
      </div>
      <div className="md:justify-self-end">{children}</div>
    </div>
  )
}
