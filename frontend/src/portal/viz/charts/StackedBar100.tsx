// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion, useReducedMotion } from 'motion/react'
import type { StackedBar100Props } from '../types'
import { formatValor } from '../format'

// Tres identidades fijas, nunca cicladas: un cuarto segmento se suma a "Otros".
const COLORES = ['bg-series-1', 'bg-series-2', 'bg-series-3'] as const

/** Composición en una barra al 100 %, con 2 px entre segmentos y leyenda con valor y porcentaje. */
export function StackedBar100({ titulo, segmentos }: StackedBar100Props) {
  const reducir = useReducedMotion()
  const positivos = segmentos.filter((s) => s.valor > 0)
  const visibles = positivos.length <= 3
    ? positivos
    : [...positivos.slice(0, 2), { id: 'otros', etiqueta: 'Otros', valor: positivos.slice(2).reduce((s, x) => s + x.valor, 0) }]
  const total = visibles.reduce((s, x) => s + x.valor, 0)
  const pct = (v: number) => (total > 0 ? v / total : 0)

  return (
    <figure className="flex flex-col gap-2.5">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] font-semibold text-ink-900">{titulo}</span>
        <span className="num text-[13px] text-ink-500">{formatValor(total, 'MONEDA')}</span>
      </figcaption>
      {total > 0 ? (
        <motion.div
          role="img"
          aria-label={`${titulo}: ${visibles.map((s) => `${s.etiqueta} ${formatValor(pct(s.valor), 'PORCENTAJE')}`).join(', ')}`}
          className="flex h-4 gap-[2px] overflow-hidden rounded-[4px]"
          style={{ originX: 0 }}
          initial={reducir ? false : { scaleX: 0.6, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
        >
          {visibles.map((s, i) => (
            <span key={s.id} title={`${s.etiqueta}: ${formatValor(s.valor, 'MONEDA')}`} className={COLORES[i]} style={{ flexGrow: s.valor, flexBasis: 0 }} />
          ))}
        </motion.div>
      ) : (
        <p className="rounded-[4px] bg-surface px-3 py-1.5 text-[12px] text-ink-500">Sin valores para este periodo.</p>
      )}
      <ul aria-label="Leyenda" className="flex flex-col gap-1">
        {visibles.map((s, i) => (
          <li key={s.id} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 text-[13px]">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${COLORES[i]}`} />
            <span className="text-ink-700">{s.etiqueta}</span>
            <span className="num text-ink-900">{formatValor(s.valor, 'MONEDA')}</span>
            <span className="num w-14 text-right text-ink-500">{formatValor(pct(s.valor), 'PORCENTAJE')}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
