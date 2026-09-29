import type { FinancialIndicatorHistoryRecord } from '@/api/public'
import { formatPeriodo } from '@/portal/financiero/formato'
import { Card } from '@/portal/components/Card'
import { buildTimeSeriesSegments, HISTORICAL_CHART_HEIGHT, HISTORICAL_CHART_WIDTH } from './chart-series'

export function RentabilidadHistoricaChart({ historial }: { historial: FinancialIndicatorHistoryRecord[] }) {
  const ordenados = [...historial]
    .sort((a, b) => a.periodo.localeCompare(b.periodo))
    .slice(-12)
  const valores = (codigo: string) => ordenados.map((record) => {
    const value = record.indicadores.find((indicator) => indicator.codigo === codigo)?.valor
    if (value === null || value === undefined) return null
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  })
  const margen = valores('REN_04')
  const roe = valores('REN_08')
  const datosDisponibles = [...margen, ...roe].filter((value): value is number => value !== null)
  const max = Math.max(...datosDisponibles, 0.01) * 1.15
  const margenSegments = buildTimeSeriesSegments(margen, max)
  const roeSegments = buildTimeSeriesSegments(roe, max)

  return (
    <Card as="section" padding="lg">
      <h2 className="text-[16px] font-semibold">Rentabilidad histórica</h2>
      <p className="mt-1 text-[12px] text-ink-500">Margen neto (REN_04) y ROE (REN_08) · 12 periodos</p>

      {ordenados.length < 2 || (margenSegments.length === 0 && roeSegments.length === 0) ? (
        <div className="mt-4 grid place-items-center rounded-lg border border-dashed border-line py-14">
          <p className="max-w-[30ch] text-center text-[13px] text-ink-500">Sin suficientes resultados REN_04 y REN_08 guardados</p>
        </div>
      ) : (
        <>
          {(() => {
            const yTicks = [max, max / 2, 0].map((v) => `${Math.round(v * 100)}%`)

            return (
              <>
                <div className="mt-3.5 flex gap-2.5">
                  <div
                    className="num flex flex-none flex-col justify-between py-0.5 text-right text-[11px] text-ink-500"
                    style={{ height: HISTORICAL_CHART_HEIGHT }}
                  >
                    {yTicks.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                  <div
                    className="relative min-w-0 flex-1 border-b border-l border-line/70"
                    style={{ height: HISTORICAL_CHART_HEIGHT }}
                  >
                    <svg
                      viewBox={`0 0 ${HISTORICAL_CHART_WIDTH} ${HISTORICAL_CHART_HEIGHT}`}
                      preserveAspectRatio="none"
                      className="absolute inset-0 h-full w-full"
                      aria-label="Margen neto y ROE por periodo"
                    >
                      {margenSegments.map((points, index) => <polyline key={`margen-${index}`} points={points} fill="none" stroke="var(--color-navy-500)" strokeWidth={6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
                      {roeSegments.map((points, index) => <polyline key={`roe-${index}`} points={points} fill="none" stroke="var(--color-emerald-brand)" strokeWidth={6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
                    </svg>
                  </div>
                </div>
                <div className="ml-[52px] mt-1.5 flex justify-between gap-1 overflow-hidden text-[11px] text-ink-500">
                  {ordenados.map((r) => (
                    <span key={r.id}>{formatPeriodo(r.periodo).slice(0, 3)}</span>
                  ))}
                </div>
              </>
            )
          })()}
          <div className="mt-3 flex flex-wrap gap-4 border-t border-line/70 pt-3">
            <span className="flex items-center gap-1.5 text-[12.5px] text-ink-700">
              <span className="h-[3px] w-[18px] rounded-sm bg-navy-500" aria-hidden="true" />
              Margen neto
            </span>
            <span className="flex items-center gap-1.5 text-[12.5px] text-ink-700">
              <span className="h-[3px] w-[18px] rounded-sm bg-emerald-brand" aria-hidden="true" />
              ROE
            </span>
          </div>
        </>
      )}
    </Card>
  )
}
