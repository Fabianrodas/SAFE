import type { ReactNode } from 'react'
import { Inbox, SearchX } from 'lucide-react'

/**
 * Dos casos distintos: "vacio" cuando todavía no hay registros (con una acción para empezar)
 * y "filtros" cuando los hay pero los filtros no dejan ninguno.
 */
const TEXTOS = {
  vacio: { title: 'Aún no hay registros', description: 'Cuando se creen, aparecerán aquí.' },
  filtros: { title: 'Sin resultados', description: 'Ningún registro coincide con los filtros. Prueba con otros o límpialos.' },
} as const

export function AdminEmptyState({ variant = 'filtros', title, description, action }: { variant?: 'vacio' | 'filtros'; title?: string; description?: string; action?: ReactNode }) {
  const Icono = variant === 'vacio' ? Inbox : SearchX
  return (
    <div className="admin-empty-state">
      <Icono aria-hidden="true" size={24} />
      <strong>{title ?? TEXTOS[variant].title}</strong>
      <span>{description ?? TEXTOS[variant].description}</span>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
