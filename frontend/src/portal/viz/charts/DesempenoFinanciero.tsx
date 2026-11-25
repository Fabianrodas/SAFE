import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import { line } from 'd3-shape'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { ChartFrame } from '../core/ChartFrame'
import { DURACION, EASE_OUT, useReducedMotion } from '../core/motion-tokens'
import { capitalizar, formatEje, formatMesCorto, formatMesLargo, formatValor } from '../format'
import { lecturas, puntosDesempeno, type PuntoDesempeno, type SerieDesempeno } from './desempeno'

const MARGEN = { izquierda: 60, derecha: 92 }
const ARRIBA = 26
const ALTO_MONTOS = 230
const ALTO_MARGEN = 120
const SEPARACION = 34
const ABAJO = 26

const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatValor(Math.abs(v), 'PORCENTAJE')}`

function Lectura({ titulo, valor, detalle, tono }: { titulo: string; valor: ReactNode; detalle?: string; tono?: 'bien' | 'mal' }) {
  return (
    <div className="min-w-0 rounded-lg bg-surface/70 px-3.5 py-2.5">
      <p className="text-[12px] font-medium text-ink-500">{titulo}</p>
      <p className={`num mt-0.5 flex items-center gap-1 text-[18px] font-semibold leading-tight ${tono === 'bien' ? 'text-emerald-deep' : tono === 'mal' ? 'text-destructive' : 'text-ink-900'}`}>
        {valor}
      </p>
      {detalle && <p className="mt-0.5 truncate text-[12px] text-ink-500">{detalle}</p>}
    </div>
  )
}

function Tabla({ puntos }: { puntos: PuntoDesempeno[] }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <caption className="sr-only">Desempeño mensual</caption>
      <thead>
        <tr className="border-b border-line text-left text-[11px] font-semibold uppercase tracking-wide text-ink-500">
          <th scope="col" className="py-2 pr-4">Periodo</th>
          <th scope="col" className="py-2 pl-4 text-right">Ingresos</th>
          <th scope="col" className="py-2 pl-4 text-right">Gastos</th>
          <th scope="col" className="py-2 pl-4 text-right">Utilidad neta</th>
          <th scope="col" className="py-2 pl-4 text-right">Margen</th>
          <th scope="col" className="py-2 pl-4 text-right">Ingresos vs. mes anterior</th>
        </tr>
      </thead>
      <tbody>
        {puntos.map((p) => (
          <tr key={p.periodo} className="border-b border-line/60 last:border-0">
            <th scope="row" className="py-2 pr-4 text-left font-medium text-ink-900">{capitalizar(formatMesLargo(p.periodo))}</th>
            <td className="num py-2 pl-4 text-right">{formatValor(p.ingresos, 'MONEDA')}</td>
            <td className="num py-2 pl-4 text-right">{formatValor(p.gastos, 'MONEDA')}</td>
            <td className="num py-2 pl-4 text-right font-semibold">{formatValor(p.utilidad, 'MONEDA')}</td>
            <td className="num py-2 pl-4 text-right">{formatValor(p.margen, 'PORCENTAJE')}</td>
            <td className="num py-2 pl-4 text-right">{p.variacionIngresos === null ? '—' : pct(p.variacionIngresos)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Plot({ ancho, puntos, margenPromedio }: { ancho: number; puntos: PuntoDesempeno[]; margenPromedio: number | null }) {
  const reducir = useReducedMotion()
  const [activo, setActivo] = useState<number | null>(null)
  const anchoInterno = Math.max(0, ancho - MARGEN.izquierda - MARGEN.derecha)
  const periodos = puntos.map((p) => p.periodo)
  const x = scaleBand<string>().domain(periodos).range([0, anchoInterno]).paddingInner(0.28).paddingOuter(0.14)
  const sub = scaleBand<string>().domain(['ingresos', 'gastos']).range([0, x.bandwidth()]).paddingInner(0.08)
  const montos = puntos.flatMap((p) => [p.ingresos, p.gastos, p.utilidad]).filter((v): v is number => v !== null)
  const y = scaleLinear().domain([Math.min(0, ...montos), Math.max(0, ...montos)]).range([ALTO_MONTOS, 0]).nice(4)
  const margenes = puntos.map((p) => p.margen).filter((v): v is number => v !== null)
  const ym = scaleLinear().domain([Math.min(0, ...margenes), Math.max(0.0001, ...margenes)]).range([ALTO_MARGEN, 0]).nice(3)
  const top2 = ARRIBA + ALTO_MONTOS + ABAJO + SEPARACION
  const alto = top2 + ALTO_MARGEN + ABAJO
  const centro = (p: string) => (x(p) ?? 0) + x.bandwidth() / 2
  const caminoUtilidad = line<PuntoDesempeno>()
    .defined((p) => p.utilidad !== null)
    .x((p) => centro(p.periodo))
    .y((p) => y(p.utilidad!))(puntos) ?? ''
  const maxIngreso = puntos.reduce<PuntoDesempeno | null>((m, p) => (p.ingresos !== null && (!m || p.ingresos > m.ingresos!) ? p : m), null)
  const paso = Math.ceil(puntos.length / Math.max(2, Math.floor(anchoInterno / 52)))

  const mover = (e: PointerEvent<SVGSVGElement>) => {
    const rel = e.clientX - e.currentTarget.getBoundingClientRect().left - MARGEN.izquierda
    const i = Math.floor((rel / anchoInterno) * puntos.length)
    setActivo(i >= 0 && i < puntos.length ? i : null)
  }
  const teclado = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const base = activo ?? puntos.length - 1
    setActivo(Math.max(0, Math.min(puntos.length - 1, base + (e.key === 'ArrowRight' ? 1 : -1))))
  }
  const p = activo !== null ? puntos[activo]! : null
  const anchoTooltip = 220
  const izq = p ? Math.min(Math.max(MARGEN.izquierda + centro(p.periodo) - anchoTooltip / 2, 0), Math.max(0, ancho - anchoTooltip)) : 0
  const atenuar = (i: number) => (activo === null || activo === i ? 1 : 0.4)

  return (
    <div className="relative">
      <svg
        width={ancho}
        height={alto}
        role="img"
        tabIndex={0}
        aria-label="Ingresos y gastos por mes con la utilidad neta, y margen neto mensual. Usa las flechas para recorrer los meses."
        onPointerMove={mover}
        onPointerLeave={() => setActivo(null)}
        onKeyDown={teclado}
        onBlur={() => setActivo(null)}
        className="block touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* Panel 1: montos */}
        <g transform={`translate(${MARGEN.izquierda},0)`}>
          <text x={-MARGEN.izquierda} y={10} className="fill-ink-500 text-[11px] font-semibold uppercase tracking-wide">Montos en dólares</text>
          <g transform={`translate(0,${ARRIBA})`}>
            {y.ticks(4).map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}>
                <line x2={anchoInterno} className={t === 0 ? 'stroke-chart-axis' : 'stroke-chart-grid'} />
                <text x={-8} dy="0.32em" textAnchor="end" className="fill-ink-500 text-[11px]">{formatEje(t, 'MONEDA')}</text>
              </g>
            ))}
            {puntos.map((pt, i) => (
              <g key={pt.periodo} opacity={atenuar(i)} className="transition-opacity duration-[var(--dur-fast)]">
                {(['ingresos', 'gastos'] as const).map((k) => {
                  const v = pt[k]
                  if (v === null) return null
                  const x0 = (x(pt.periodo) ?? 0) + (sub(k) ?? 0)
                  return (
                    <motion.rect
                      key={k}
                      x={x0}
                      y={y(Math.max(0, v))}
                      width={sub.bandwidth()}
                      height={Math.abs(y(v) - y(0))}
                      rx={3}
                      className={k === 'ingresos' ? 'fill-series-1' : 'fill-series-2'}
                      style={{ originY: 1, transformBox: 'fill-box' }}
                      initial={reducir ? false : { scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: DURACION.grafico, delay: i * 0.04, ease: EASE_OUT }}
                    />
                  )
                })}
              </g>
            ))}
            <motion.path
              d={caminoUtilidad}
              fill="none"
              strokeWidth={2.5}
              strokeLinejoin="round"
              className="stroke-series-3"
              initial={reducir ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: DURACION.grafico, delay: 0.2, ease: EASE_OUT }}
            />
            {puntos.map((pt, i) => pt.utilidad !== null && (
              <g key={pt.periodo} opacity={atenuar(i)}>
                <circle cx={centro(pt.periodo)} cy={y(pt.utilidad)} r={4.5} strokeWidth={2} className="fill-series-3 stroke-card" />
                {i === puntos.length - 1 && (
                  <text x={anchoInterno + 8} y={y(pt.utilidad)} dy="0.32em" className="fill-ink-900 text-[11px] font-semibold">
                    Utilidad {formatEje(pt.utilidad, 'MONEDA')}
                  </text>
                )}
              </g>
            ))}
            {maxIngreso && maxIngreso.ingresos !== null && puntos.length > 2 && (
              <text
                x={(x(maxIngreso.periodo) ?? 0) + (sub('ingresos') ?? 0) + sub.bandwidth() / 2}
                y={y(maxIngreso.ingresos) - 6}
                textAnchor="middle"
                className="fill-ink-700 text-[10px] font-semibold"
              >
                Máx.
              </text>
            )}
            {puntos.map((pt, i) => i % paso === 0 || i === puntos.length - 1 ? (
              <text key={pt.periodo} x={centro(pt.periodo)} y={ALTO_MONTOS + 18} textAnchor="middle" className={`text-[12px] capitalize ${activo === i ? 'fill-ink-900 font-semibold' : 'fill-ink-500'}`}>
                {formatMesCorto(pt.periodo)}
              </text>
            ) : null)}
          </g>
        </g>

        {/* Panel 2: margen neto */}
        <g transform={`translate(${MARGEN.izquierda},${top2})`}>
          <text x={-MARGEN.izquierda} y={-14} className="fill-ink-500 text-[11px] font-semibold uppercase tracking-wide">Margen neto</text>
          {ym.ticks(3).map((t) => (
            <g key={t} transform={`translate(0,${ym(t)})`}>
              <line x2={anchoInterno} className={t === 0 ? 'stroke-chart-axis' : 'stroke-chart-grid'} />
              <text x={-8} dy="0.32em" textAnchor="end" className="fill-ink-500 text-[11px]">{formatEje(t, 'PORCENTAJE')}</text>
            </g>
          ))}
          {puntos.map((pt, i) => pt.margen !== null && (
            <g key={pt.periodo} opacity={atenuar(i)}>
              <motion.rect
                x={(x(pt.periodo) ?? 0) + x.bandwidth() * 0.2}
                y={ym(Math.max(0, pt.margen))}
                width={x.bandwidth() * 0.6}
                height={Math.abs(ym(pt.margen) - ym(0))}
                rx={3}
                className={pt.margen >= (margenPromedio ?? 0) ? 'fill-series-3' : 'fill-series-3/45'}
                style={{ originY: 1, transformBox: 'fill-box' }}
                initial={reducir ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: DURACION.grafico, delay: 0.3 + i * 0.04, ease: EASE_OUT }}
              />
              <text x={centro(pt.periodo)} y={ym(Math.max(0, pt.margen)) - 5} textAnchor="middle" className="fill-ink-900 text-[11px] font-semibold">
                {formatEje(pt.margen, 'PORCENTAJE')}
              </text>
            </g>
          ))}
          {margenPromedio !== null && (
            <g transform={`translate(0,${ym(margenPromedio)})`}>
              <line x2={anchoInterno} strokeDasharray="4 4" className="stroke-ink-700" strokeWidth={1} />
              <text x={anchoInterno + 8} dy="0.32em" className="fill-ink-700 text-[11px] font-semibold">
                Prom. {formatEje(margenPromedio, 'PORCENTAJE')}
              </text>
            </g>
          )}
        </g>

        {activo !== null && (
          <line
            x1={MARGEN.izquierda + centro(puntos[activo]!.periodo)}
            x2={MARGEN.izquierda + centro(puntos[activo]!.periodo)}
            y1={ARRIBA}
            y2={top2 + ALTO_MARGEN}
            strokeDasharray="3 3"
            className="pointer-events-none stroke-chart-axis"
          />
        )}
      </svg>

      <AnimatePresence>
        {p && (
          <motion.div
            key="tooltip"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, left: izq }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducir ? 0 : DURACION.rapida, ease: EASE_OUT }}
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-popover/95 p-3 shadow-[var(--shadow-float)] backdrop-blur"
            style={{ width: anchoTooltip }}
          >
            <p className="mb-2 text-[12px] font-semibold text-ink-900">{capitalizar(formatMesLargo(p.periodo))}</p>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[12px]">
              {([['Ingresos', p.ingresos, 'bg-series-1'], ['Gastos', p.gastos, 'bg-series-2'], ['Utilidad neta', p.utilidad, 'bg-series-3']] as const).map(([n, v, c]) => (
                <div key={n} className="contents">
                  <dt className="flex items-center gap-1.5 text-ink-700"><span className={`h-2 w-2 rounded-full ${c}`} />{n}</dt>
                  <dd className="num text-right font-semibold text-ink-900">{formatValor(v, 'MONEDA')}</dd>
                </div>
              ))}
              <dt className="mt-1 border-t border-line/70 pt-1 text-ink-700">Margen neto</dt>
              <dd className="num mt-1 border-t border-line/70 pt-1 text-right font-semibold text-ink-900">{formatValor(p.margen, 'PORCENTAJE')}</dd>
              {p.variacionIngresos !== null && (
                <>
                  <dt className="text-ink-700">Ingresos vs. mes anterior</dt>
                  <dd className={`num text-right font-semibold ${p.variacionIngresos >= 0 ? 'text-emerald-deep' : 'text-destructive'}`}>{pct(p.variacionIngresos)}</dd>
                </>
              )}
            </dl>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * Desempeño financiero mensual: columnas de ingresos y gastos con la utilidad neta
 * superpuesta (misma escala en dólares) y, debajo, el margen neto con su promedio.
 * Arriba, las lecturas que el gráfico respalda.
 */
export function DesempenoFinanciero({
  titulo,
  ayudaTema,
  ayudaTexto,
  descripcion,
  serie,
  acciones,
  cargando,
  mensajeVacio = 'Confirma al menos dos periodos financieros para ver la evolución.',
}: {
  titulo: string
  ayudaTema?: string
  ayudaTexto?: string
  descripcion?: string
  serie: SerieDesempeno
  acciones?: ReactNode
  cargando?: boolean
  mensajeVacio?: string
}) {
  const puntos = useMemo(() => puntosDesempeno(serie), [serie])
  const l = useMemo(() => lecturas(puntos), [puntos])
  const vacio = puntos.filter((p) => p.ingresos !== null).length < 2
  const Flecha = (l.crecimientoIngresos ?? 0) >= 0 ? ArrowUpRight : ArrowDownRight
  const resumen = l.crecimientoIngresos !== null
    ? `Los ingresos cambiaron ${pct(l.crecimientoIngresos)} entre ${formatMesLargo(puntos[0]!.periodo)} y ${formatMesLargo(puntos[puntos.length - 1]!.periodo)}; margen neto promedio ${formatValor(l.margenPromedio, 'PORCENTAJE')}.`
    : undefined

  return (
    <ChartFrame
      titulo={titulo}
      ayudaTema={ayudaTema}
      ayudaTexto={ayudaTexto}
      descripcion={descripcion}
      acciones={acciones}
      alto={ARRIBA + ALTO_MONTOS + ALTO_MARGEN + ABAJO * 2 + SEPARACION}
      vacio={vacio}
      cargando={cargando}
      mensajeVacio={mensajeVacio}
      resumen={resumen}
      leyenda={[
        { id: 'ingresos', nombre: 'Ingresos', color: 'series-1' },
        { id: 'gastos', nombre: 'Gastos', color: 'series-2' },
        { id: 'utilidad', nombre: 'Utilidad neta (línea) y margen neto', color: 'series-3' },
      ]}
      tabla={<Tabla puntos={puntos} />}
    >
      {({ ancho }) => (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Lectura
              titulo="Ingresos en el periodo"
              valor={l.crecimientoIngresos === null ? '—' : <><Flecha className="h-4 w-4" aria-hidden="true" />{pct(l.crecimientoIngresos)}</>}
              tono={l.crecimientoIngresos === null ? undefined : l.crecimientoIngresos >= 0 ? 'bien' : 'mal'}
              detalle={`De ${formatMesCorto(puntos[0]!.periodo)} a ${formatMesCorto(puntos[puntos.length - 1]!.periodo)}`}
            />
            <Lectura titulo="Margen neto promedio" valor={formatValor(l.margenPromedio, 'PORCENTAJE')} detalle="Utilidad por cada dólar vendido" />
            <Lectura
              titulo="Mejor mes"
              valor={l.mejorMes ? formatValor(l.mejorMes.utilidad, 'MONEDA') : '—'}
              detalle={l.mejorMes ? `Utilidad en ${formatMesLargo(l.mejorMes.periodo)}` : undefined}
            />
            <Lectura
              titulo="Gastos frente a ingresos"
              valor={l.gastosMasRapido === null ? '—' : l.gastosMasRapido ? 'Crecen más rápido' : 'Bajo control'}
              tono={l.gastosMasRapido === null ? undefined : l.gastosMasRapido ? 'mal' : 'bien'}
              detalle="Ritmo de crecimiento en el periodo"
            />
          </div>
          <Plot ancho={ancho} puntos={puntos} margenPromedio={l.margenPromedio} />
        </div>
      )}
    </ChartFrame>
  )
}
