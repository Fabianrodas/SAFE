import type { FinancialIndicatorHistoryRecord } from '@/api/public'
import { Card } from '@/portal/components/Card'
import { formatPeriodo } from '@/portal/financiero/formato'
import { buildTimeSeriesSegments, HISTORICAL_CHART_HEIGHT, HISTORICAL_CHART_WIDTH } from './chart-series'

export function LiquidezHistoricaChart({ historial }: { historial: FinancialIndicatorHistoryRecord[] }) {
  const ordenados = [...historial]
    .sort((a, b) => a.periodo.localeCompare(b.periodo))
    .slice(-12)
  const liquidez = ordenados.map((record) => {
      const row = record.indicadores.find((indicator) => indicator.codigo === 'LIQ_01')
      if (row?.valor === null || row?.valor === undefined) return null
      const value = Number(row.valor)
      return Number.isFinite(value) ? value : null
    })
  const valoresDisponibles = liquidez.filter((value): value is number => value !== null)
  const max = Math.max(...valoresDisponibles, 1) * 1.15
  const segments = buildTimeSeriesSegments(liquidez, max)

  return (
    <Card as="section" padding="lg">
      <h2 className="text-[16px] font-semibold">Liquidez histórica</h2>
      <p className="mt-1 text-[12px] text-ink-500">Liquidez corriente (LIQ_01) por periodo confirmado</p>

      {segments.length === 0 ? (
        <div className="mt-4 grid place-items-center rounded-lg border border-dashed border-line py-14">
          <p className="max-w-[30ch] text-center text-[13px] text-ink-500">Sin suficientes resultados LIQ_01 guardados</p>
        </div>
      ) : (
        <>
          {(() => {
            const yTicks = [max, max / 2, 0].map((v) => v.toFixed(1))

            return (
              <div className="mt-3.5 flex gap-2.5">
                <div
                  className="num flex flex-none flex-col justify-between py-0.5 text-right text-[11px] text-ink-500"
                  style={{ height: HISTORICAL_CHART_HEIGHT }}
                >
                  {yTicks.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
                <div className="relative min-w-0 flex-1 border-b border-l border-line/70" style={{ height: HISTORICAL_CHART_HEIGHT }}>
                  <svg
                    viewBox={`0 0 ${HISTORICAL_CHART_WIDTH} ${HISTORICAL_CHART_HEIGHT}`}
                    preserveAspectRatio="none"
                    className="absolute inset-0 h-full w-full"
                    aria-label="Liquidez corriente por periodo"
                  >
                    {segments.map((points, index) => <polyline key={index} points={points} fill="none" stroke="var(--color-navy-500)" strokeWidth={6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
                  </svg>
                </div>
              </div>
            )
          })()}
          <div className="ml-[52px] mt-1.5 flex justify-between gap-1 overflow-hidden text-[11px] text-ink-500">
            {ordenados.map((record) => <span key={record.id}>{formatPeriodo(record.periodo).slice(0, 3)}</span>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 border-t border-line/70 pt-3">
            <span className="flex items-center gap-1.5 text-[12.5px] text-ink-700">
              <span className="h-[3px] w-[18px] rounded-sm bg-navy-500" aria-hidden="true" />
              Resultado LIQ_01 guardado
            </span>
          </div>
        </>
      )}
    </Card>
  )
}
