// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion } from 'motion/react'
import type { ProgressRingProps } from '../types'
import { DURACION, EASE_OUT, useReducedMotion } from '../core/motion-tokens'

const TAMANO = { sm: 64, md: 96, lg: 132 } as const
const GROSOR = { sm: 6, md: 8, lg: 10 } as const
const TEXTO = { sm: 'text-[15px]', md: 'text-[22px]', lg: 'text-[34px]' } as const

const COLOR: Record<NonNullable<ProgressRingProps['tono']>, string> = {
  VERDE: 'var(--color-emerald-brand)',
  AMARILLO: 'var(--color-amber-brand)',
  ROJO: 'var(--color-destructive)',
  NO_DISPONIBLE: 'var(--color-ink-500)',
  NO_INTERPRETABLE: 'var(--color-ink-500)',
  neutro: 'var(--color-series-1)',
}

/** Anillo de progreso: `etiqueta` va en el centro (por ejemplo "89" o "75 %"). */
export function ProgressRing({ valor, etiqueta, detalle, tamano = 'md', tono = 'neutro' }: ProgressRingProps) {
  const reducir = useReducedMotion()
  const lado = TAMANO[tamano]
  const grosor = GROSOR[tamano]
  const radio = (lado - grosor) / 2
  const fraccion = Math.min(1, Math.max(0, Number.isFinite(valor) ? valor : 0))

  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: lado, height: lado }}>
        <svg width={lado} height={lado} className="-rotate-90" aria-hidden="true">
          <circle cx={lado / 2} cy={lado / 2} r={radio} fill="none" stroke="var(--color-surface)" strokeWidth={grosor} />
          <motion.circle
            cx={lado / 2}
            cy={lado / 2}
            r={radio}
            fill="none"
            stroke={COLOR[tono]}
            strokeWidth={grosor}
            strokeLinecap="round"
            initial={reducir ? false : { pathLength: 0 }}
            animate={{ pathLength: fraccion }}
            transition={{ duration: reducir ? 0 : DURACION.grafico * 1.4, ease: EASE_OUT }}
          />
        </svg>
        <span className={`absolute inset-0 grid place-items-center font-semibold tracking-tight text-ink-900 ${TEXTO[tamano]}`}>
          {etiqueta}
        </span>
      </div>
      {detalle && <figcaption className="max-w-[18ch] text-center text-[12px] leading-snug text-ink-500">{detalle}</figcaption>}
    </figure>
  )
}
