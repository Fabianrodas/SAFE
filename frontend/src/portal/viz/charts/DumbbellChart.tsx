// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion, useReducedMotion } from 'motion/react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { DumbbellChartProps } from '../types'
import { formatDelta, formatValor } from '../format'
import { cambioFavorable, escalaCambio, variacionRelativa } from './logica-b'

const TONO = {
  mejora: { linea: 'bg-emerald-brand', punto: 'bg-emerald-brand', texto: 'text-emerald-deep', etiqueta: 'Mejora' },
  empeora: { linea: 'bg-destructive', punto: 'bg-destructive', texto: 'text-destructive', etiqueta: 'Empeora' },
  neutro: { linea: 'bg-ink-500', punto: 'bg-ink-700', texto: 'text-ink-500', etiqueta: 'Sin cambio' },
}

const pctTexto = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.round(Math.abs(v) * 100)} %`

/**
 * Periodo A → B por fila sobre una escala común de variación relativa:
 * A queda en 0 y B en su cambio porcentual, así las filas se comparan entre sí
 * aunque cada indicador tenga otra unidad.
 */
export function DumbbellChart({ etiquetaA, etiquetaB, filas }: DumbbellChartProps) {
  const reducir = useReducedMotion()
  const limite = escalaCambio(filas.map(variacionRelativa))
  const pct = (v: number) => 50 + (Math.max(-limite, Math.min(limite, v)) / limite) * 50

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Leyenda" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-700">
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border-2 border-ink-500 bg-card" />{etiquetaA} (punto de partida)</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-ink-700" />{etiquetaB}</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-emerald-brand" />Mejora</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-destructive" />Empeora</li>
      </ul>

      <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-x-4 md:grid" aria-hidden="true">
        <span />
        <div className="relative h-4 text-[11px] text-ink-500">
          <span className="num absolute left-0">{pctTexto(-limite)}</span>
          <span className="absolute left-1/2 -translate-x-1/2">Sin cambio</span>
          <span className="num absolute right-0">{pctTexto(limite)}</span>
        </div>
        <span />
      </div>

      <ul className="flex flex-col divide-y divide-line/70">
        {filas.map((fila, i) => {
          const rel = variacionRelativa(fila)
          const fav = cambioFavorable(fila)
          const tono = fav === null ? TONO.neutro : fav ? TONO.mejora : TONO.empeora
          const completos = fila.a !== null && fila.b !== null
          const Icon = !completos || fila.a === fila.b ? Minus : fila.b! > fila.a! ? ArrowUpRight : ArrowDownRight
          const xb = rel === null ? 50 : pct(rel)
          const resumen = `${fila.nombre}: ${etiquetaA} ${formatValor(fila.a, fila.unidad)}, ${etiquetaB} ${formatValor(fila.b, fila.unidad)}${rel !== null ? ` (${pctTexto(rel)})` : ''}${completos ? `, ${tono.etiqueta.toLowerCase()}` : ''}.`
          return (
            <li key={fila.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 py-2.5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
              <span className="text-[13px] font-semibold leading-snug text-ink-900">{fila.nombre}</span>
              <div className="relative h-5" role="img" aria-label={resumen} title={resumen}>
                <span className="absolute inset-y-0 left-1/2 w-px bg-chart-axis" />
                {rel !== null && (
                  <motion.span
                    className={`absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full ${tono.linea}`}
                    style={{ left: `${Math.min(50, xb)}%`, width: `${Math.abs(xb - 50)}%`, originX: xb >= 50 ? 0 : 1 }}
                    initial={reducir ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.6, delay: i * 0.03, ease: [0.23, 1, 0.32, 1] }}
                  />
                )}
                {fila.a !== null && (
                  <span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-500 bg-card" />
                )}
                {rel !== null && (
                  <motion.span
                    className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card ${tono.punto}`}
                    style={{ left: `${xb}%` }}
                    initial={reducir ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.24, delay: 0.35 + i * 0.03 }}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 md:justify-end">
                <span className="num text-[12.5px] text-ink-700">
                  {formatValor(fila.a, fila.unidad)} → <strong className="text-ink-900">{formatValor(fila.b, fila.unidad)}</strong>
                </span>
                {completos && (
                  <span className={`inline-flex min-w-[76px] items-center justify-end gap-0.5 text-[12px] font-semibold ${tono.texto}`}>
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {fila.a === fila.b ? tono.etiqueta : formatDelta({ valor: fila.b! - fila.a! }, fila.unidad)}
                    {fav !== null && <span className="sr-only">, {tono.etiqueta.toLowerCase()}</span>}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
