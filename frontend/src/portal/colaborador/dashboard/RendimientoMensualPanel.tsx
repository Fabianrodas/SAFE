import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { CollaboratorDashboard, CollaboratorDashboardMetric } from '@/api/public'
import { Card } from '@/portal/components/Card'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { formatMesCorto, formatMesLargo } from '@/portal/viz'
import { textoRangoDias } from '@/portal/vista/periodos'
import { AYUDA_DASHBOARD_COLABORADOR } from './ayudas-campos'
import { formatMetrica, formatVariacion, variacionFavorable } from './formato-metricas'

function ChipVariacion({ metrica, referencia }: { metrica: CollaboratorDashboardMetric; referencia: string }) {
  if (metrica.variacion === null) {
    return <span className="text-[12.5px] text-ink-500">Sin comparación</span>
  }
  const favorable = variacionFavorable(metrica)
  const Flecha = metrica.variacion > 0 ? ArrowUpRight : metrica.variacion < 0 ? ArrowDownRight : Minus
  const tono = favorable === true
    ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
    : favorable === false
      ? 'bg-destructive/12 text-destructive'
      : 'bg-surface text-ink-700'
  return (
    <span className={`num inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[12px] font-semibold ${tono}`}>
      <Flecha className="size-3.5" aria-hidden="true" strokeWidth={2.4} />
      {formatVariacion(metrica.variacion)}
      <span className="sr-only">
        {' '}vs. {referencia}, {favorable === true ? 'favorable' : favorable === false ? 'desfavorable' : 'sin cambio'}
      </span>
    </span>
  )
}

const claveTramo = (p: CollaboratorDashboardMetric['serie'][number]) => p.mes ?? `sem-${p.semana}`
const nombreTramo = (p: CollaboratorDashboardMetric['serie'][number]) => p.mes ? formatMesLargo(p.mes) : `semana ${p.semana}`

/** Barras por semana (Mes) o por mes (YTD y MAT), con su valor encima. */
function BarrasPorTramo({ metrica }: { metrica: CollaboratorDashboardMetric }) {
  const maximo = Math.max(1, ...metrica.serie.map((p) => p.valor))
  return (
    <div
      role="img"
      aria-label={`Evolución de ${metrica.titulo.toLowerCase()}: ${metrica.serie
        .map((p) => `${nombreTramo(p)}, ${formatMetrica(metrica.clave, p.valor)}`)
        .join('; ')}`}
      className="flex h-40 items-end gap-1.5 sm:gap-3 border-b border-line px-1"
    >
      {metrica.serie.map((p, i) => {
        const ultima = i === metrica.serie.length - 1
        return (
          <div key={claveTramo(p)} aria-hidden="true" className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span className={`num font-semibold ${metrica.serie.length > 6 ? 'text-[10px]' : 'text-[12px]'} ${ultima ? 'text-ink-900' : 'text-ink-500'}`}>
              {formatMetrica(metrica.clave, p.valor)}
            </span>
            <span
              className={`animate-safe-bar-grow-y w-full max-w-14 rounded-t-md ${ultima ? 'bg-series-1' : 'bg-series-1/40 dark:bg-series-1/65'}`}
              style={{ height: `${Math.max(4, (p.valor / maximo) * 100)}%`, animationDelay: `${i * 60}ms` }}
            />
          </div>
        )
      })}
    </div>
  )
}

export function RendimientoMensualPanel({ resumen }: { resumen: CollaboratorDashboard }) {
  const { metricas, vista, comparable } = resumen
  const titulo = vista === 'MES' ? 'Rendimiento del mes' : `Rendimiento ${vista}`
  const actual = textoRangoDias(resumen.desde, resumen.hasta)
  const referencia = textoRangoDias(resumen.anterior_desde, resumen.anterior_hasta)
  const anterior = (m: CollaboratorDashboardMetric) => m.total_anterior === null ? '—' : formatMetrica(m.clave, m.total_anterior)
  const [activa, setActiva] = useState(metricas[0]?.clave ?? 'SERVICIOS')
  if (metricas.length === 0) {
    return (
      <Card as="section" padding="lg" className="h-full">
        <h2 className="text-[16px] font-semibold text-ink-900">{titulo}</h2>
        <p className="mt-4 text-[13px] text-ink-500">No hay métricas disponibles por el momento.</p>
      </Card>
    )
  }
  const metrica = metricas.find((m) => m.clave === activa) ?? metricas[0]!

  return (
    <Card as="section" padding="lg" className="flex h-full flex-col" aria-labelledby="rendimiento-titulo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="rendimiento-titulo" className="flex items-center gap-1.5 text-[16px] font-semibold text-ink-900">
          {titulo}
          <AyudaInfo tema={titulo} texto={AYUDA_DASHBOARD_COLABORADOR.rendimiento} />
        </h2>
      </div>

      <div
        role="tablist"
        aria-label="Métrica de rendimiento"
        className="-mx-4.5 mt-3 flex gap-1.5 overflow-x-auto px-4.5 pb-1 [scrollbar-width:none] sm:flex-wrap [&>*]:shrink-0"
      >
        {metricas.map((m) => {
          const seleccionada = m.clave === metrica.clave
          return (
            <button
              key={m.clave}
              type="button"
              role="tab"
              aria-selected={seleccionada}
              onClick={() => setActiva(m.clave)}
              className={`min-h-9 rounded-full border px-3.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                seleccionada
                  ? 'border-navy-600 bg-navy-600 text-white'
                  : 'border-line bg-card text-ink-700 hover:border-ink-500'
              }`}
            >
              {m.titulo}
            </button>
          )
        })}
      </div>

      <div key={metrica.clave} role="tabpanel" aria-label={metrica.titulo} className="animate-safe-step mt-4 flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="leading-none">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">{actual}</span>
            <span className="num mt-1.5 block font-display text-[32px] font-bold text-ink-900">
              {formatMetrica(metrica.clave, metrica.total_actual)}
            </span>
          </p>
          <p className="flex flex-col items-end gap-1 text-right">
            <ChipVariacion metrica={metrica} referencia={referencia} />
            <span className="text-[12.5px] text-ink-500">
              {referencia}: <span className="num font-semibold text-ink-700">{anterior(metrica)}</span>
            </span>
          </p>
        </div>

        {metrica.serie.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line p-5 text-center text-[13px] text-ink-500">
            Sin datos de {metrica.titulo.toLowerCase()} en este periodo todavía.
          </p>
        ) : (
          <div>
            <BarrasPorTramo metrica={metrica} />
            <div className="mt-1.5 flex gap-1.5 px-1 sm:gap-3" aria-hidden="true">
              {metrica.serie.map((p) => (
                <span key={claveTramo(p)} className="min-w-0 flex-1 text-center text-[11.5px] text-ink-500">
                  {p.mes ? formatMesCorto(p.mes) : `Sem. ${p.semana}`}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto">
          <h3 className="text-[13px] font-semibold text-ink-700">Comparación con el año anterior</h3>
          {!comparable && <p className="mt-1 text-[12.5px] text-ink-500">Tu cuenta aún no existía en todo ese periodo; la comparación aparecerá cuando haya un año de historial.</p>}
          <div className="mt-1.5 overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px] sm:text-[13px]">
              <caption className="sr-only">Comparación de métricas de rendimiento con el año anterior</caption>
              <thead>
                <tr className="border-b border-line text-left text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">
                  <th className="py-2 pl-2 pr-3">Métrica</th>
                  <th className="py-2 pr-3 text-right">Actual</th>
                  <th className="py-2 pr-3 text-right">Anterior</th>
                  <th className="py-2 pr-2 text-right">Variación</th>
                </tr>
              </thead>
              <tbody>
                {metricas.map((m) => (
                  <tr key={m.clave} className={`border-b border-line/70 last:border-b-0 ${m.clave === metrica.clave ? 'bg-surface/70' : ''}`}>
                    <td className="py-2 pl-2 pr-3 font-semibold text-ink-900">{m.titulo}</td>
                    <td className="num whitespace-nowrap py-2 pr-3 text-right text-ink-700">{formatMetrica(m.clave, m.total_actual)}</td>
                    <td className="num whitespace-nowrap py-2 pr-3 text-right text-ink-700">{anterior(m)}</td>
                    <td className="py-2 pr-2 text-right"><ChipVariacion metrica={m} referencia={referencia} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Card>
  )
}
