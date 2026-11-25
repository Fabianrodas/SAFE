// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { useState } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import { motion, useReducedMotion } from 'motion/react'
import type { WaterfallChartProps } from '../types'
import { ChartFrame } from '../core/ChartFrame'
import { formatEje, formatValor } from '../format'
import { tramosCascada } from './logica-c'

const MARGEN = { arriba: 24, derecha: 8, abajo: 40, izquierda: 56 }
const COLOR = { inicio: 'fill-series-1', suma: 'fill-series-1', resta: 'fill-series-2', total: 'fill-series-3' } as const

/** Cascada: de dónde sale el total. Barras desde cero en los extremos, flotantes en los pasos. */
export function WaterfallChart({ titulo, pasos, unidad, ayudaTema, ayudaTexto }: WaterfallChartProps) {
  const reducir = useReducedMotion()
  const [activo, setActivo] = useState<string | null>(null)
  const tramos = tramosCascada(pasos)
  const total = tramos[tramos.length - 1]
  const resumen = total ? `${titulo}: ${pasos.map((p) => `${p.etiqueta} ${formatValor(p.valor, unidad)}`).join(', ')}.` : undefined

  const tabla = (
    <table className="w-full border-collapse text-[13px]">
      <caption className="sr-only">{titulo}</caption>
      <thead>
        <tr className="text-left text-ink-500">
          <th scope="col" className="py-2 pr-4 font-medium">Concepto</th>
          <th scope="col" className="py-2 pl-4 text-right font-medium">Valor</th>
        </tr>
      </thead>
      <tbody>
        {pasos.map((p) => (
          <tr key={p.id} className="border-t border-line/70">
            <th scope="row" className="py-2 pr-4 text-left font-medium text-ink-900">{p.etiqueta}</th>
            <td className="num py-2 pl-4 text-right text-ink-900">{p.tipo === 'resta' ? '−' : ''}{formatValor(Math.abs(p.valor), unidad)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <ChartFrame titulo={titulo} ayudaTema={ayudaTema} ayudaTexto={ayudaTexto} alto={260} vacio={pasos.length < 2} resumen={resumen} tabla={tabla}>
      {({ ancho, alto }) => {
        const anchoInterno = Math.max(0, ancho - MARGEN.izquierda - MARGEN.derecha)
        const altoInterno = alto - MARGEN.arriba - MARGEN.abajo
        const valores = tramos.flatMap((t) => [t.desde, t.hasta])
        const y = scaleLinear().domain([Math.min(0, ...valores), Math.max(0, ...valores)]).range([altoInterno, 0]).nice(4)
        const x = scaleBand<string>().domain(tramos.map((t) => t.id)).range([0, anchoInterno]).paddingInner(0.32).paddingOuter(0.12)
        return (
          <svg width={ancho} height={alto} role="img" aria-label={resumen} className="block">
            <g transform={`translate(${MARGEN.izquierda},${MARGEN.arriba})`}>
              {y.ticks(4).map((t) => (
                <g key={t} transform={`translate(0,${y(t)})`}>
                  <line x2={anchoInterno} className={t === 0 ? 'stroke-chart-axis' : 'stroke-chart-grid'} />
                  <text x={-8} dy="0.32em" textAnchor="end" className="fill-ink-500 text-[11px]">{formatEje(t, unidad)}</text>
                </g>
              ))}
              {tramos.map((t, i) => {
                const x0 = x(t.id) ?? 0
                const top = y(Math.max(t.desde, t.hasta))
                const h = Math.max(1, Math.abs(y(t.desde) - y(t.hasta)))
                const siguiente = tramos[i + 1]
                const atenuado = activo !== null && activo !== t.id
                return (
                  <g
                    key={t.id}
                    onPointerEnter={() => setActivo(t.id)}
                    onPointerLeave={() => setActivo(null)}
                    className="transition-opacity duration-[var(--dur-fast)]"
                    style={{ opacity: atenuado ? 0.45 : 1 }}
                  >
                    <title>{`${t.etiqueta}: ${t.tipo === 'resta' ? '−' : ''}${formatValor(Math.abs(t.valor), unidad)}`}</title>
                    <rect x={x0 - 4} y={0} width={x.bandwidth() + 8} height={altoInterno} fill="transparent" />
                    <motion.rect
                      x={x0}
                      y={top}
                      width={x.bandwidth()}
                      height={h}
                      rx={4}
                      className={COLOR[t.tipo]}
                      style={{ originY: t.hasta >= t.desde ? 1 : 0, transformBox: 'fill-box' }}
                      initial={reducir ? false : { scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.6, delay: i * 0.06, ease: [0.23, 1, 0.32, 1] }}
                    />
                    {siguiente && (
                      <line
                        x1={x0 + x.bandwidth()}
                        x2={(x(siguiente.id) ?? 0)}
                        y1={y(t.hasta)}
                        y2={y(t.hasta)}
                        strokeDasharray="3 3"
                        className="stroke-chart-axis"
                      />
                    )}
                    <text x={x0 + x.bandwidth() / 2} y={top - 6} textAnchor="middle" className="fill-ink-900 text-[11px] font-semibold">
                      {t.tipo === 'resta' ? '−' : ''}{formatEje(Math.abs(t.valor), unidad)}
                    </text>
                    <foreignObject x={x0 - 8} y={altoInterno + 6} width={x.bandwidth() + 16} height={MARGEN.abajo - 6}>
                      <p className="line-clamp-2 text-center text-[11px] leading-tight text-ink-500">{t.etiqueta}</p>
                    </foreignObject>
                  </g>
                )
              })}
            </g>
          </svg>
        )
      }}
    </ChartFrame>
  )
}
