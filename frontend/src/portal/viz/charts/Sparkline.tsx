// Dueño: Persona A.
import { line, curveMonotoneX } from 'd3-shape'
import { motion } from 'motion/react'
import type { SparklineProps } from '../types'
import { useElementSize } from '../core/useElementSize'
import { DURACION, EASE_OUT, useReducedMotion } from '../core/motion-tokens'

const TONO: Record<NonNullable<SparklineProps['tono']>, string> = {
  neutro: 'var(--color-series-1)',
  positivo: 'var(--color-emerald-deep)',
  negativo: 'var(--color-destructive)',
}

/**
 * Tendencia mínima sin ejes: línea de 2 px y punto final.
 * Escala propia por tarjeta (su trabajo es la forma, no la comparación entre tarjetas).
 */
export function Sparkline({ valores, ariaLabel, tono = 'neutro', alto = 32 }: SparklineProps) {
  const { ref, ancho } = useElementSize<HTMLDivElement>()
  const reducir = useReducedMotion()
  const puntos = valores
    .map((v, i) => ({ v, i }))
    .filter((p): p is { v: number; i: number } => typeof p.v === 'number' && Number.isFinite(p.v))

  if (puntos.length < 2) return <div ref={ref} style={{ height: alto }} aria-hidden="true" />

  const min = Math.min(...puntos.map((p) => p.v))
  const max = Math.max(...puntos.map((p) => p.v))
  const rango = max - min || 1
  const pad = 3
  const x = (i: number) => pad + (i / Math.max(1, valores.length - 1)) * Math.max(0, ancho - pad * 2)
  const y = (v: number) => pad + (1 - (v - min) / rango) * (alto - pad * 2)
  const d = line<{ v: number; i: number }>().x((p) => x(p.i)).y((p) => y(p.v)).curve(curveMonotoneX)(puntos) ?? ''
  const ultimo = puntos[puntos.length - 1]!
  const color = TONO[tono]

  return (
    <div ref={ref} style={{ height: alto }}>
      {ancho > 0 && (
        <svg width={ancho} height={alto} role="img" aria-label={ariaLabel} className="overflow-visible">
          <motion.path
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reducir ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: DURACION.grafico, ease: EASE_OUT }}
          />
          <circle cx={x(ultimo.i)} cy={y(ultimo.v)} r={3} fill={color} stroke="var(--color-card)" strokeWidth={2} />
        </svg>
      )}
    </div>
  )
}
