import { motion } from 'motion/react'
import { DURACION, EASE_OUT, useReducedMotion } from '@/portal/viz'

export type VistaTendencia = 'linea' | 'barras'

const OPCIONES: { id: VistaTendencia; etiqueta: string }[] = [
  { id: 'linea', etiqueta: 'Tendencia' },
  { id: 'barras', etiqueta: 'Por mes' },
]

/** Control segmentado: la píldora se desliza hacia la opción elegida (continuidad espacial). */
export function VistaGrafico({ valor, onCambio }: { valor: VistaTendencia; onCambio: (v: VistaTendencia) => void }) {
  const reducir = useReducedMotion()
  return (
    <div role="group" aria-label="Vista del gráfico" className="inline-flex rounded-lg bg-surface p-0.5">
      {OPCIONES.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => onCambio(o.id)}
          className="relative min-h-8 rounded-md px-3 text-[13px] font-medium text-ink-700 transition-colors duration-[var(--dur-fast)] aria-pressed:text-ink-900 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {valor === o.id && (
            <motion.span
              layoutId="vista-grafico-pildora"
              className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-card)]"
              transition={{ duration: reducir ? 0 : DURACION.base, ease: EASE_OUT }}
            />
          )}
          <span className="relative">{o.etiqueta}</span>
        </button>
      ))}
    </div>
  )
}
