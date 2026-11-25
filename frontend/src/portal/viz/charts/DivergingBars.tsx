// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion, useReducedMotion } from 'motion/react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { DivergingBarsProps } from '../types'
import { formatDelta } from '../format'

/** Variación por rubro desde un cero central, con etiqueta directa. El color dice si es buena. */
export function DivergingBars({ titulo, filas, unidad }: DivergingBarsProps) {
  const reducir = useReducedMotion()
  const max = Math.max(...filas.map((f) => Math.abs(f.variacion ?? 0)), 0) || 1
  return (
    <section aria-label={titulo} className="flex flex-col gap-3">
      <ul aria-label="Leyenda" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-700">
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-3 rounded-[2px] bg-emerald-brand" />Cambio favorable</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-3 rounded-[2px] bg-destructive" />Cambio desfavorable</li>
      </ul>
      <ul className="flex flex-col gap-1.5">
        {filas.map((f, i) => {
          const v = f.variacion
          const ancho = v === null ? 0 : (Math.abs(v) / max) * 50
          const color = f.favorable === null ? 'bg-ink-500/60' : f.favorable ? 'bg-emerald-brand' : 'bg-destructive'
          const texto = f.favorable === null ? 'text-ink-700' : f.favorable ? 'text-emerald-deep' : 'text-destructive'
          const Icon = v === null || v === 0 ? Minus : v > 0 ? ArrowUpRight : ArrowDownRight
          const etiquetaValor = v === null ? 'Sin dato' : formatDelta({ valor: v }, unidad)
          return (
            <li key={f.id} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_88px] items-center gap-3 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_100px]">
              <span className="text-[13px] font-medium leading-snug text-ink-900">{f.etiqueta}</span>
              <div
                className="relative h-6"
                role="img"
                aria-label={`${f.etiqueta}: ${etiquetaValor}${f.favorable === null ? '' : f.favorable ? ', favorable' : ', desfavorable'}`}
                title={`${f.etiqueta}: ${etiquetaValor}`}
              >
                <span className="absolute inset-y-0 left-1/2 w-px bg-chart-axis" />
                {v !== null && v !== 0 && (
                  <motion.span
                    className={`absolute inset-y-1 ${color} ${v > 0 ? 'rounded-r-[4px]' : 'rounded-l-[4px]'}`}
                    style={{ left: v > 0 ? '50%' : `${50 - ancho}%`, width: `${ancho}%`, originX: v > 0 ? 0 : 1 }}
                    initial={reducir ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.6, delay: i * 0.04, ease: [0.23, 1, 0.32, 1] }}
                  />
                )}
              </div>
              <span className={`num inline-flex items-center justify-end gap-0.5 text-[12.5px] font-semibold ${texto}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {etiquetaValor}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
