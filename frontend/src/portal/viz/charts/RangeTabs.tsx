// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { useId, useRef, type KeyboardEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { RangeTabsProps } from '../types'

/** Control segmentado (radiogroup) con flechas de teclado y un indicador que se desliza. */
export function RangeTabs<T extends string = string>({ etiqueta, opciones, valor, onCambio }: RangeTabsProps<T>) {
  const reducir = useReducedMotion()
  const grupo = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const teclado = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!paso) return
    e.preventDefault()
    const siguiente = (i + paso + opciones.length) % opciones.length
    onCambio(opciones[siguiente].id)
    refs.current[siguiente]?.focus()
  }

  return (
    <div role="radiogroup" aria-label={etiqueta} className="inline-flex rounded-lg bg-surface p-0.5">
      {opciones.map((o, i) => {
        const activo = o.id === valor
        return (
          <button
            key={o.id}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={activo}
            tabIndex={activo ? 0 : -1}
            onClick={() => onCambio(o.id)}
            onKeyDown={(e) => teclado(e, i)}
            className={`relative min-h-8 rounded-md px-3 text-[13px] font-medium transition-colors duration-[var(--dur-fast)] focus-visible:outline-2 focus-visible:outline-ring ${activo ? 'text-ink-900' : 'text-ink-500 hover:text-ink-900'}`}
          >
            {activo && (
              <motion.span
                layoutId={`rango-${grupo}`}
                className="absolute inset-0 rounded-md bg-card shadow-[0_1px_2px_oklch(0.25_0.02_250/12%)]"
                transition={reducir ? { duration: 0 } : { duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
              />
            )}
            <span className="relative">{o.etiqueta}</span>
          </button>
        )
      })}
    </div>
  )
}
