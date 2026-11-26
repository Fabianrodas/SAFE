import { useEffect, useState } from 'react'
import type { LucideIcon } from 'lucide-react'

export type SeccionIndice = { id: string; etiqueta: string; icono: LucideIcon }

/**
 * Índice de secciones de Editar perfil: lateral y fijo en escritorio, fila desplazable en móvil.
 * Mismo patrón que `IndiceSecciones` de Configuración (empresa); cuando la Persona A lo
 * extraiga a `portal/components/`, este archivo puede reemplazarse por ese componente.
 */
export function IndiceEdicion({ secciones, etiqueta = 'Secciones del perfil' }: { secciones: SeccionIndice[]; etiqueta?: string }) {
  const [activa, setActiva] = useState(secciones[0]?.id ?? '')

  useEffect(() => {
    const calcular = () => {
      let actual = secciones[0]?.id ?? ''
      for (const { id } of secciones) {
        const elemento = document.getElementById(id)
        if (elemento && elemento.getBoundingClientRect().top <= 160) actual = id
      }
      const primera = document.getElementById(secciones[0]?.id ?? '')?.getBoundingClientRect()
      const ultima = document.getElementById(secciones[secciones.length - 1]?.id ?? '')?.getBoundingClientRect()
      if (primera && ultima && primera.top < 0 && ultima.bottom <= window.innerHeight + 2) {
        actual = secciones[secciones.length - 1]!.id
      }
      setActiva(actual)
    }
    calcular()
    window.addEventListener('scroll', calcular, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', calcular, { capture: true })
  }, [secciones])

  return (
    <nav aria-label={etiqueta} className="lg:sticky lg:top-24">
      <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {secciones.map(({ id, etiqueta, icono: Icono }) => {
          const actual = activa === id
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${id}`}
                aria-current={actual ? 'location' : undefined}
                onClick={(evento) => {
                  evento.preventDefault()
                  setActiva(id)
                  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
                className={`flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 lg:rounded-lg lg:border-transparent lg:px-3 ${
                  actual
                    ? 'border-navy-600 bg-navy-600 text-white lg:bg-navy-500/10 lg:text-navy-700 dark:lg:text-white'
                    : 'border-line bg-card text-ink-700 hover:text-ink-900 lg:bg-transparent lg:hover:bg-surface'
                }`}
              >
                <Icono className="size-4 shrink-0" aria-hidden="true" />
                {etiqueta}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
