import { ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

/**
 * Regreso estándar de todo el portal: flecha + sección padre en negrita y,
 * si se indica, la página actual como miga ("← Marketplace / Perfil profesional").
 */
export function Migas({
  etiqueta,
  actual,
  to,
  onVolver,
}: {
  /** Sección a la que se regresa. */
  etiqueta: string
  /** Nombre corto de la página actual. */
  actual?: string
  /** Ruta de regreso; -1 vuelve a la página anterior. */
  to?: string | -1
  onVolver?: () => void
}) {
  const navigate = useNavigate()
  const volver = () => {
    if (onVolver) onVolver()
    else if (to === -1) navigate(-1)
    else if (to) navigate(to)
  }
  return (
    <nav aria-label="Migas de pan" className="flex min-h-10 items-center gap-2 text-[13px]">
      <button
        type="button"
        onClick={volver}
        className="flex min-h-10 items-center gap-1.5 rounded-md font-semibold text-navy-600 transition-colors duration-[var(--dur-fast)] hover:text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {etiqueta}
      </button>
      {actual && (
        <>
          <span aria-hidden="true" className="text-ink-500">/</span>
          <span aria-current="page" className="truncate text-ink-500">{actual}</span>
        </>
      )}
    </nav>
  )
}
