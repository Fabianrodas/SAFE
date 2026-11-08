import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getCompanyFinancialRecordComparison,
  getMyFinancialRecords,
  type FinancialDraftRecord,
  type FinancialIndicatorComparison,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatPeriodo } from '@/portal/financiero/formato'
import { Card } from '@/portal/components/Card'
import { Badge } from '@/portal/components/Badge'

function formatValue(value: string | null, unit: string | null): string {
  if (value === null) return 'No disponible'
  const number = Number(value)
  if (!Number.isFinite(number)) return 'No disponible'
  if (unit === 'PORCENTAJE') return `${(number * 100).toFixed(1)}%`
  if (unit === 'DIAS') return `${Math.round(number)} días`
  if (unit === 'VECES') return `${number.toFixed(2)}x`
  return number.toFixed(2)
}

function formatDifference(value: string | null, unit: string | null): string {
  if (value === null) return 'No disponible'
  const number = Number(value)
  if (!Number.isFinite(number)) return 'No disponible'
  const sign = number > 0 ? '+' : ''
  if (unit === 'PORCENTAJE') return `${sign}${(number * 100).toFixed(1)} pp`
  if (unit === 'DIAS') return `${sign}${Math.round(number)} días`
  return `${sign}${number.toFixed(2)}`
}

function formatBenchmark(row: FinancialIndicatorComparison['indicadores'][number]): string {
  const benchmark = row.benchmark
  if (!benchmark) return 'Sin benchmark aplicable'
  const rank = benchmark.percentil_estimado
  const position = rank === null
    ? benchmark.posicion === 'POR_DEBAJO_P10' ? 'Menor que P10' : 'Mayor que P90'
    : `P${Number(rank).toFixed(1)}`
  return `${position} · muestra ${benchmark.cantidad_muestra}`
}

export function CompararIndicadoresScreen() {
  const navigate = useNavigate()
  const { empresaActiva, registrosFinancieros, companyContextLoading, companyContextUnavailable } = usePortalData()
  const [persistedRecords, setPersistedRecords] = useState<{
    companyId: string
    rows: FinancialDraftRecord[]
  } | null>(null)
  const [recordsApiError, setRecordsApiError] = useState(false)
  const [recordsRetry, setRecordsRetry] = useState(0)
  const [selection, setSelection] = useState<{ companyId: string; idA: string; idB: string } | null>(null)
  const [comparisonState, setComparisonState] = useState<{
    key: string
    value: FinancialIndicatorComparison
  } | null>(null)
  const [comparisonErrorKey, setComparisonErrorKey] = useState<string | null>(null)
  const [comparisonRetry, setComparisonRetry] = useState(0)

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getMyFinancialRecords()
      .then((rows) => {
        if (cancelled) return
        setPersistedRecords({ companyId: empresaActiva.id, rows })
        setRecordsApiError(false)
      })
      .catch(() => {
        if (!cancelled) {
          setPersistedRecords(null)
          setRecordsApiError(true)
        }
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, recordsRetry, companyContextLoading, companyContextUnavailable])

  const opciones = useMemo(() => {
    const fallbackRecords = registrosFinancieros[empresaActiva.id] ?? []
    const records = persistedRecords?.companyId === empresaActiva.id
      ? persistedRecords.rows
      : fallbackRecords
    return records
      .filter((record) => record.estado === 'VIGENTE' || record.estado === 'REEMPLAZADO')
      .sort((a, b) => b.periodo.localeCompare(a.periodo) || b.version - a.version)
  }, [empresaActiva.id, registrosFinancieros, persistedRecords])

  const defaultA = opciones[1]?.id ?? opciones[0]?.id ?? ''
  const defaultB = opciones[0]?.id ?? ''
  const selectionValid = selection?.companyId === empresaActiva.id
    && opciones.some((record) => record.id === selection.idA)
    && opciones.some((record) => record.id === selection.idB)
  const idA = selectionValid ? selection.idA : defaultA
  const idB = selectionValid ? selection.idB : defaultB

  const etiqueta = (recordId: string) => {
    const record = opciones.find((row) => row.id === recordId)
    return record ? `${formatPeriodo(record.periodo)} (v${record.version})` : 'Periodo'
  }

  const comparisonKey = `${empresaActiva.id}:${idA}:${idB}`
  const comparison = comparisonState?.key === comparisonKey ? comparisonState.value : null
  const comparisonError = comparisonErrorKey === comparisonKey
  const comparisonLoading = Boolean(idA && idB && idA !== idB && !comparison && !comparisonError)

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    if (!idA || !idB || idA === idB) return
    let cancelled = false
    getCompanyFinancialRecordComparison(empresaActiva.id, idA, idB)
      .then((result) => {
        if (!cancelled) setComparisonState({ key: comparisonKey, value: result })
      })
      .catch(() => {
        if (!cancelled) setComparisonErrorKey(comparisonKey)
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, idA, idB, comparisonKey, comparisonRetry, companyContextLoading, companyContextUnavailable])

  if (opciones.length < 2) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Comparar indicadores</h1>
        {recordsApiError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <span>No pudimos cargar los periodos guardados.</span>
            <button type="button" onClick={() => setRecordsRetry((attempt) => attempt + 1)} className="font-semibold underline">Reintentar</button>
          </div>
        )}
        <p className="text-[14px] text-ink-700">Necesitas al menos 2 periodos confirmados para comparar.</p>
        <button
          type="button"
          onClick={() => navigate('/app/indicadores')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Indicadores
        </button>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-5">
      <div>
        <button type="button" onClick={() => navigate('/app/indicadores')} className="flex items-center gap-1.5 text-[13px] font-semibold text-navy-500">
          ← Indicadores
        </button>
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Comparar indicadores</h1>
        {comparison && (
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            {formatPeriodo(comparison.periodo_a.periodo)} (v{comparison.periodo_a.version}) frente a {formatPeriodo(comparison.periodo_b.periodo)} (v{comparison.periodo_b.version})
          </p>
        )}
      </div>

      {(recordsApiError || comparisonError) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>{recordsApiError ? 'Los periodos visibles pueden ser provisionales.' : 'No pudimos cargar la comparación guardada.'}</span>
          <button
            type="button"
            onClick={() => recordsApiError
              ? setRecordsRetry((attempt) => attempt + 1)
              : setComparisonRetry((attempt) => attempt + 1)}
            className="font-semibold underline"
          >
            Reintentar
          </button>
        </div>
      )}

      <Card as="section">
        <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2">
          <div>
            <label htmlFor="comparison-period-a" className="mb-1.5 block text-[12.5px] font-semibold text-ink-700">Periodo A</label>
            <select id="comparison-period-a" value={idA} onChange={(event) => setSelection({ companyId: empresaActiva.id, idA: event.target.value, idB })} className="min-h-11 w-full rounded-md border border-line bg-card px-2.5 text-[14px]">
              {opciones.map((record) => <option key={record.id} value={record.id}>{etiqueta(record.id)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="comparison-period-b" className="mb-1.5 block text-[12.5px] font-semibold text-ink-700">Periodo B</label>
            <select id="comparison-period-b" value={idB} onChange={(event) => setSelection({ companyId: empresaActiva.id, idA, idB: event.target.value })} className="min-h-11 w-full rounded-md border border-line bg-card px-2.5 text-[14px]">
              {opciones.map((record) => <option key={record.id} value={record.id}>{etiqueta(record.id)}</option>)}
            </select>
          </div>
        </div>
        {idA === idB && (
          <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] font-semibold text-destructive">
            Selecciona dos periodos distintos para comparar.
          </p>
        )}
      </Card>

      {comparisonLoading && <p role="status" className="text-sm text-ink-500">Cargando resultados y benchmarks vigentes…</p>}
      {comparisonError && (
        <button type="button" onClick={() => setComparisonRetry((attempt) => attempt + 1)} className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700">
          Reintentar comparación
        </button>
      )}
      {comparison && (
        <Card as="section" padding="lg">
          <h2 className="text-[16px] font-semibold">Indicadores guardados y referencia sectorial</h2>
          <p className="mt-1 text-[12px] text-ink-500">El benchmark usa el cluster, tamaño y vigencia del periodo B. No extrapolamos valores fuera de P10–P90.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-ink-500">
                  <th scope="col" className="px-2 py-2 text-[11px] font-semibold uppercase">Indicador</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Periodo A</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Periodo B</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Variación</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Cambio %</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Semáforo B</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Referencia sectorial B</th>
                </tr>
              </thead>
              <tbody>
                {comparison.indicadores.map((row) => {
                  return (
                    <tr key={row.codigo} className="border-t border-line/70">
                      <td className="px-2 py-2">
                        <span className="block font-medium">{row.nombre}</span>
                        <span className="font-mono text-[10.5px] text-ink-500">{row.codigo}</span>
                      </td>
                      <td className="num px-2 py-2 text-right">{formatValue(row.a.valor, row.unidad)}</td>
                      <td className="num px-2 py-2 text-right font-semibold">{formatValue(row.b.valor, row.unidad)}</td>
                      <td className="num px-2 py-2 text-right">{formatDifference(row.variacion, row.unidad)}</td>
                      <td className="num px-2 py-2 text-right">{row.variacion_porcentual === null ? 'No disponible' : `${(Number(row.variacion_porcentual) * 100).toFixed(1)}%`}</td>
                      <td className="px-2 py-2 text-right">
                        <Badge size="xs" className={row.b.semaforo === 'VERDE' ? 'bg-emerald-soft text-emerald-deep' : row.b.semaforo === 'AMARILLO' ? 'bg-amber-soft text-amber-deep' : row.b.semaforo === 'ROJO' ? 'bg-danger-soft text-destructive' : 'bg-surface text-ink-500'}>
                          {row.b.semaforo ?? 'No disponible'}
                        </Badge>
                      </td>
                      <td className="px-2 py-2 text-right text-ink-700">
                        <span className="block">{formatBenchmark(row)}</span>
                        {row.benchmark && <span className="block text-[10.5px] text-ink-500">{row.benchmark.fuente} · {formatPeriodo(row.benchmark.periodo_referencia)}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  )
}
