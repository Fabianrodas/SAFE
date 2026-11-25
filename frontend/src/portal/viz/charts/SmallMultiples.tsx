// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { line } from 'd3-shape'
import { motion, useReducedMotion } from 'motion/react'
import type { PeriodoISO, SmallMultiplesProps } from '../types'
import { crearEscalas } from '../core/scales'
import { useElementSize } from '../core/useElementSize'
import { formatEje, formatMesCorto, formatMesLargo, formatValor } from '../format'
import { SemaforoChip } from './SemaforoChip'

const ALTO = 120
const MARGEN = { arriba: 8, derecha: 12, abajo: 22, izquierda: 44 }
const COLUMNAS = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' } as const

type Item = SmallMultiplesProps['items'][number]

/** Un gráfico pequeño por indicador, cada uno con su propia escala Y. */
export function SmallMultiples({ periodos, items, columnas = 3 }: SmallMultiplesProps) {
  return (
    <ul className={`grid grid-cols-1 gap-3.5 sm:grid-cols-2 ${COLUMNAS[columnas]}`}>
      {items.map((item) => (
        <li key={item.codigo}>
          <Multiple item={item} periodos={periodos} />
        </li>
      ))}
    </ul>
  )
}

function ultimoIndice(valores: (number | null)[]): number {
  for (let i = valores.length - 1; i >= 0; i--) if (valores[i] !== null && Number.isFinite(valores[i])) return i
  return -1
}

function Multiple({ item, periodos }: { item: Item; periodos: PeriodoISO[] }) {
  const reducir = useReducedMotion()
  const { ref, ancho } = useElementSize<HTMLDivElement>()
  const [activo, setActivo] = useState<number | null>(null)
  const ultimo = ultimoIndice(item.valores)
  const puntos = item.valores.filter((v) => v !== null).length
  const esc = ancho > 0
    ? crearEscalas({ ancho, alto: ALTO, categorias: periodos, valores: item.valores, forma: 'linea', margen: MARGEN, numTicks: 3 })
    : null
  const camino = esc
    ? line<number | null>()
        .defined((v) => v !== null && Number.isFinite(v))
        .x((_, i) => esc.x(periodos[i]))
        .y((v) => esc.y(v as number))(item.valores) ?? ''
    : ''
  // Rangos estrechos repiten etiquetas ("3,1x" tres veces): entonces solo queda la rejilla.
  const etiquetasY = esc ? esc.ticksY.map((t) => formatEje(t, item.unidad)) : []
  const etiquetasUnicas = new Set(etiquetasY).size === etiquetasY.length
  const foco = activo ?? ultimo
  const valorFoco = foco >= 0 ? item.valores[foco] : null

  const mover = (e: PointerEvent<SVGSVGElement>) => {
    if (!esc || periodos.length < 2) return
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - MARGEN.izquierda
    const paso = esc.anchoInterno / (periodos.length - 1)
    setActivo(Math.max(0, Math.min(periodos.length - 1, Math.round(x / paso))))
  }
  const teclado = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const base = activo ?? ultimo
    setActivo(Math.max(0, Math.min(periodos.length - 1, base + (e.key === 'ArrowRight' ? 1 : -1))))
  }

  return (
    <figure className="flex h-full flex-col gap-2 rounded-xl border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <figcaption className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink-900">{item.nombre}</figcaption>
        {item.semaforo && <SemaforoChip semaforo={item.semaforo} />}
      </div>
      <p className="flex items-baseline gap-2" aria-live="polite">
        <span className="font-display text-[20px] font-semibold leading-none text-ink-900">{formatValor(valorFoco, item.unidad)}</span>
        {foco >= 0 && <span className="text-[12px] text-ink-500">{formatMesLargo(periodos[foco])}</span>}
      </p>
      <div ref={ref} className="min-w-0">
        {puntos < 2 ? (
          <p className="grid place-items-center rounded-lg border border-dashed border-line text-center text-[12px] text-ink-500" style={{ height: ALTO }}>
            Se necesita más de un periodo para ver la tendencia.
          </p>
        ) : esc && (
          <svg
            width={ancho}
            height={ALTO}
            role="img"
            tabIndex={0}
            aria-label={`${item.nombre}: ${periodos.map((p, i) => `${formatMesLargo(p)} ${formatValor(item.valores[i], item.unidad)}`).join('; ')}`}
            onPointerMove={mover}
            onPointerLeave={() => setActivo(null)}
            onKeyDown={teclado}
            onBlur={() => setActivo(null)}
            className="block touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <g transform={`translate(${MARGEN.izquierda},${MARGEN.arriba})`}>
              {esc.ticksY.map((t, i) => (
                <g key={t} transform={`translate(0,${esc.y(t)})`}>
                  <line x2={esc.anchoInterno} className="stroke-chart-grid" />
                  {etiquetasUnicas && <text x={-8} dy="0.32em" textAnchor="end" className="fill-ink-500 text-[10px]">{etiquetasY[i]}</text>}
                </g>
              ))}
              {[0, periodos.length - 1].map((i) => (
                <text key={i} x={esc.x(periodos[i])} y={esc.altoInterno + 16} textAnchor={i === 0 ? 'start' : 'end'} className="fill-ink-500 text-[10px] capitalize">
                  {formatMesCorto(periodos[i])}
                </text>
              ))}
              <motion.path
                d={camino}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className="stroke-navy-600"
                initial={reducir ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
              />
              {activo !== null && (
                <line x1={esc.x(periodos[activo])} x2={esc.x(periodos[activo])} y2={esc.altoInterno} className="stroke-chart-axis" strokeDasharray="3 3" />
              )}
              {valorFoco !== null && foco >= 0 && Number.isFinite(valorFoco) && (
                <circle cx={esc.x(periodos[foco])} cy={esc.y(valorFoco)} r={4} strokeWidth={2} className="fill-navy-600 stroke-card" />
              )}
            </g>
          </svg>
        )}
      </div>
    </figure>
  )
}
