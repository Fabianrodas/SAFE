// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { area, curveMonotoneX, line } from 'd3-shape'
import { AnimatePresence, motion } from 'motion/react'
import type { TrendChartProps, TrendSerie, UnidadValor } from '../types'
import { capitalizar, formatEje, formatMesCorto, formatMesLargo, formatValor } from '../format'
import { ChartFrame } from '../core/ChartFrame'
import { ChartDataTable } from '../core/ChartDataTable'
import { crearEscalas, type FormaGrafico, type Margen } from '../core/scales'
import { DURACION, EASE_OUT, useReducedMotion } from '../core/motion-tokens'
import { puntosDe, resumirTendencia, type Punto } from './trend-summary'

// Nombres literales: Tailwind v4 solo emite las variables de tema que encuentra escritas en el código.
const COLOR_SERIE: Record<TrendSerie['color'], string> = {
  'series-1': 'var(--color-series-1)',
  'series-2': 'var(--color-series-2)',
  'series-3': 'var(--color-series-3)',
}
const COLOR = (serie: TrendSerie) => COLOR_SERIE[serie.color]
const ALTO_ETIQUETA = 14

/** Separa verticalmente las etiquetas directas para que no se pisen. */
function separarEtiquetas(items: { id: string; y: number }[], alto: number): Map<string, number> {
  const ordenadas = [...items].sort((a, b) => a.y - b.y)
  for (let k = 1; k < ordenadas.length; k++) {
    const previa = ordenadas[k - 1]!
    if (ordenadas[k]!.y - previa.y < ALTO_ETIQUETA) ordenadas[k]!.y = previa.y + ALTO_ETIQUETA
  }
  const exceso = (ordenadas[ordenadas.length - 1]?.y ?? 0) - alto
  if (exceso > 0) ordenadas.forEach((e) => { e.y -= exceso })
  return new Map(ordenadas.map((e) => [e.id, e.y]))
}

function barra(x: number, yValor: number, yCero: number, ancho: number, radio: number): string {
  const arriba = Math.min(yValor, yCero)
  const alto = Math.abs(yCero - yValor)
  const r = Math.min(radio, ancho / 2, alto)
  const abajo = arriba + alto
  if (yValor <= yCero) {
    return `M${x},${abajo}V${arriba + r}Q${x},${arriba} ${x + r},${arriba}H${x + ancho - r}Q${x + ancho},${arriba} ${x + ancho},${arriba + r}V${abajo}Z`
  }
  return `M${x},${arriba}V${abajo - r}Q${x},${abajo} ${x + r},${abajo}H${x + ancho - r}Q${x + ancho},${abajo} ${x + ancho},${abajo - r}V${arriba}Z`
}

function Plot({
  ancho,
  alto,
  periodos,
  series,
  unidad,
  forma,
  resumen,
}: {
  ancho: number
  alto: number
  periodos: string[]
  series: TrendSerie[]
  unidad: UnidadValor
  forma: FormaGrafico
  resumen?: string
}) {
  const reducir = useReducedMotion()
  const gradienteId = useId()
  const [activo, setActivo] = useState<number | null>(null)
  const etiquetasDirectas = forma !== 'barras' && series.length <= 4
  const margen: Margen = { arriba: 12, derecha: etiquetasDirectas ? 76 : 12, abajo: 28, izquierda: 60 }

  const escalas = useMemo(
    () => crearEscalas({ ancho, alto, categorias: periodos, valores: series.flatMap((s) => s.valores), forma, margen }),
    // margen depende solo de etiquetasDirectas, que ya deriva de forma y series.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ancho, alto, periodos, series, forma, etiquetasDirectas],
  )
  const { anchoInterno, altoInterno, x, y, ticksY, anchoBanda } = escalas
  const yCero = y(Math.max(Math.min(0, ticksY[ticksY.length - 1] ?? 0), ticksY[0] ?? 0))
  const incluyeCero = (ticksY[0] ?? 1) <= 0 && (ticksY[ticksY.length - 1] ?? -1) >= 0

  const maxEtiquetasX = Math.max(2, Math.floor(anchoInterno / 56))
  const pasoX = Math.ceil(periodos.length / maxEtiquetasX)

  const indiceCercano = (px: number) => {
    let mejor = 0
    let distancia = Infinity
    periodos.forEach((p, i) => {
      const d = Math.abs(x(p) - px)
      if (d < distancia) { distancia = d; mejor = i }
    })
    return mejor
  }

  const alMover = (e: PointerEvent<SVGRectElement>) => {
    const caja = e.currentTarget.getBoundingClientRect()
    setActivo(indiceCercano(e.clientX - caja.left))
  }

  const alTeclado = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const delta = e.key === 'ArrowRight' ? 1 : -1
      setActivo((a) => Math.min(periodos.length - 1, Math.max(0, (a ?? periodos.length - 1) + (a === null ? 0 : delta))))
    } else if (e.key === 'Escape') {
      setActivo(null)
    }
  }

  const etiquetas = etiquetasDirectas
    ? separarEtiquetas(
        series.flatMap((s) => {
          const puntos = puntosDe(s)
          const ultimo = puntos[puntos.length - 1]
          return ultimo ? [{ id: s.id, y: y(ultimo.v) }] : []
        }),
        altoInterno,
      )
    : new Map<string, number>()

  const n = series.length
  const separacion = 2
  const anchoBarra = n > 0 ? Math.max(2, (anchoBanda - separacion * (n - 1)) / n) : 0
  const transicion = { duration: reducir ? 0 : DURACION.grafico, ease: EASE_OUT }

  const xActivo = activo !== null ? x(periodos[activo]!) : 0
  const anchoTooltip = 196
  const izquierdaTooltip = Math.min(
    Math.max(margen.izquierda + xActivo - anchoTooltip / 2, 0),
    Math.max(0, ancho - anchoTooltip),
  )

  return (
    <div className="relative">
      <svg
        width={ancho}
        height={alto}
        role="img"
        aria-label={resumen ?? 'Gráfico de tendencia'}
        tabIndex={0}
        onKeyDown={alTeclado}
        onBlur={() => setActivo(null)}
        className="block overflow-visible rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <defs>
          {series.map((s) => (
            <linearGradient key={s.id} id={`${gradienteId}-${s.id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={COLOR(s)} stopOpacity={0.18} />
              <stop offset="100%" stopColor={COLOR(s)} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <g transform={`translate(${margen.izquierda},${margen.arriba})`}>
          {ticksY.map((t) => (
            <g key={t}>
              <line x1={0} x2={anchoInterno} y1={y(t)} y2={y(t)} stroke="var(--color-chart-grid)" />
              <text x={-10} y={y(t)} dy="0.32em" textAnchor="end" className="num fill-ink-500 text-[12px]">
                {formatEje(t, unidad)}
              </text>
            </g>
          ))}
          {incluyeCero && <line x1={0} x2={anchoInterno} y1={yCero} y2={yCero} stroke="var(--color-chart-axis)" />}

          {periodos.map((p, i) => {
            const ultimo = i === periodos.length - 1
            if (i % pasoX !== 0 && !ultimo) return null
            if (!ultimo && periodos.length - 1 - i < pasoX && i !== 0) return null
            const ancla = forma === 'barras' ? 'middle' : i === 0 ? 'start' : ultimo ? 'end' : 'middle'
            return (
              <text key={p} x={x(p)} y={altoInterno + 20} textAnchor={ancla} className={`fill-ink-500 text-[12px] capitalize ${activo === i ? 'font-semibold fill-ink-900' : ''}`}>
                {formatMesCorto(p)}
              </text>
            )
          })}

          {forma === 'barras'
            ? series.map((s, k) =>
                s.valores.map((v, i) => {
                  if (typeof v !== 'number' || !Number.isFinite(v)) return null
                  const x0 = x(periodos[i]!) - anchoBanda / 2 + k * (anchoBarra + separacion)
                  return (
                    <motion.path
                      key={`${s.id}-${i}`}
                      d={barra(x0, y(v), yCero, anchoBarra, 4)}
                      fill={COLOR(s)}
                      opacity={activo === null || activo === i ? 1 : 0.45}
                      style={{ transformBox: 'fill-box', transformOrigin: v >= 0 ? 'bottom' : 'top' }}
                      initial={reducir ? false : { scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ ...transicion, delay: reducir ? 0 : i * 0.03 }}
                    />
                  )
                }),
              )
            : series.map((s) => {
                const puntos = puntosDe(s)
                const trazo = line<Punto>().x((p) => x(periodos[p.i]!)).y((p) => y(p.v)).curve(curveMonotoneX)(puntos) ?? ''
                const relleno = forma === 'area'
                  ? area<Punto>().x((p) => x(periodos[p.i]!)).y0(altoInterno).y1((p) => y(p.v)).curve(curveMonotoneX)(puntos) ?? ''
                  : ''
                const ultimo = puntos[puntos.length - 1]
                return (
                  <g key={s.id}>
                    {relleno && (
                      <motion.path
                        d={relleno}
                        fill={`url(#${gradienteId}-${s.id})`}
                        initial={reducir ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ ...transicion, delay: reducir ? 0 : DURACION.grafico * 0.5 }}
                      />
                    )}
                    <motion.path
                      d={trazo}
                      fill="none"
                      stroke={COLOR(s)}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={reducir ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={transicion}
                    />
                    {ultimo && (
                      <circle cx={x(periodos[ultimo.i]!)} cy={y(ultimo.v)} r={3.5} fill={COLOR(s)} stroke="var(--color-card)" strokeWidth={2} />
                    )}
                    {ultimo && etiquetasDirectas && (
                      <text
                        x={anchoInterno + 10}
                        y={etiquetas.get(s.id) ?? y(ultimo.v)}
                        dy="0.32em"
                        className="num fill-ink-700 text-[12px] font-semibold"
                      >
                        {formatEje(ultimo.v, unidad)}
                      </text>
                    )}
                  </g>
                )
              })}

          {activo !== null && (
            <g pointerEvents="none">
              {forma !== 'barras' && (
                <line x1={xActivo} x2={xActivo} y1={0} y2={altoInterno} stroke="var(--color-chart-axis)" />
              )}
              {forma !== 'barras' &&
                series.map((s) => {
                  const v = s.valores[activo]
                  if (typeof v !== 'number' || !Number.isFinite(v)) return null
                  return <circle key={s.id} cx={xActivo} cy={y(v)} r={4.5} fill={COLOR(s)} stroke="var(--color-card)" strokeWidth={2} />
                })}
            </g>
          )}

          {/* Zona de interacción más grande que las marcas: no hay que apuntar a un punto de 4 px. */}
          <rect
            x={0}
            y={0}
            width={anchoInterno}
            height={altoInterno}
            fill="transparent"
            onPointerMove={alMover}
            onPointerDown={alMover}
            onPointerLeave={() => setActivo(null)}
          />
        </g>
      </svg>

      <AnimatePresence>
        {activo !== null && (
          <motion.div
            key="tooltip"
            role="status"
            aria-live="polite"
            initial={reducir ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, left: izquierdaTooltip }}
            exit={{ opacity: 0, transition: { duration: DURACION.rapida } }}
            transition={{ duration: reducir ? 0 : DURACION.rapida, ease: EASE_OUT }}
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-popover/95 p-2.5 shadow-[var(--shadow-float)] backdrop-blur"
            style={{ width: anchoTooltip }}
          >
            <p className="mb-1.5 text-[12px] font-semibold text-ink-900">{capitalizar(formatMesLargo(periodos[activo]!))}</p>
            <ul className="flex flex-col gap-1">
              {series.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 text-[12px]">
                  <span className="flex items-center gap-1.5 text-ink-700">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: COLOR(s) }} />
                    {s.nombre}
                  </span>
                  <span className="num font-semibold text-ink-900">{formatValor(s.valores[activo] ?? null, unidad)}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function TrendChart({
  titulo,
  descripcion,
  periodos,
  series,
  unidad,
  forma = 'linea',
  alto = 260,
  mensajeVacio,
  acciones,
  cargando,
  error,
  onReintentar,
}: TrendChartProps) {
  const vacio = periodos.length < 2 || series.every((s) => puntosDe(s).length === 0)
  const resumen = vacio ? undefined : resumirTendencia(series[0], periodos, unidad)
  return (
    <ChartFrame
      titulo={titulo}
      descripcion={descripcion}
      acciones={acciones}
      alto={alto}
      cargando={cargando}
      error={error}
      onReintentar={onReintentar}
      vacio={vacio}
      mensajeVacio={mensajeVacio}
      resumen={resumen}
      leyenda={series.map((s) => ({ id: s.id, nombre: s.nombre, color: s.color }))}
      tabla={<ChartDataTable caption={titulo} periodos={periodos} series={series} unidad={unidad} />}
    >
      {({ ancho, alto: altoPlot }) => (
        <Plot ancho={ancho} alto={altoPlot} periodos={periodos} series={series} unidad={unidad} forma={forma} resumen={resumen} />
      )}
    </ChartFrame>
  )
}
