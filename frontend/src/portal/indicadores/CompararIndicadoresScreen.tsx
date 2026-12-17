import { useEffect, useMemo, useState } from 'react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { useNavigate } from 'react-router-dom'
import {
  getCompanyFinancialRecordComparison,
  getMyFinancialRecords,
  type FinancialIndicatorComparison,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatPeriodo } from '@/portal/financiero/formato'
import { registroDesdeBorrador } from '@/portal/financiero/wizard-steps'
import { cierreDeReferencia, vigentesPorPeriodo } from '@/portal/financiero/viz-model'
import type { RegistroFinanciero } from '@/portal/types'
import { Card } from '@/portal/components/Card'
import { DataTable, DumbbellChart, formatDelta, formatValor, type DataTableColumna } from '@/portal/viz'
import { SemaforoChip } from '@/portal/viz/charts/SemaforoChip'
import { FACTORES, numeroDe, semaforoDe, unidadViz } from './viz-model'
import { BarraVista } from '@/portal/vista/BarraVista'
import { useVista } from '@/portal/vista/useVista'
import { useVistaFinanciera } from '@/portal/vista/useVistaFinanciera'
import { comparacionDeVista } from '@/portal/vista/comparacion'
import { notaComparacion, textoRango } from '@/portal/vista/periodos'
import { Migas } from '@/portal/components/Migas'
import { formulaLegible } from './formula-legible'
import { AYUDA_INDICADORES } from './ayudas-vistas'

type FilaComparacion = FinancialIndicatorComparison['indicadores'][number]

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
    rows: RegistroFinanciero[]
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
        setPersistedRecords({ companyId: empresaActiva.id, rows: rows.map(registroDesdeBorrador) })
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
    return vigentesPorPeriodo(records)
  }, [empresaActiva.id, registrosFinancieros, persistedRecords])

  const defaultA = cierreDeReferencia(opciones)?.id ?? ''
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

  const [vista, setVista] = useVista()
  const mensual = vista === 'MES'
  const periodoDe = (id: string) => opciones.find((row) => row.id === id)?.periodo
  const consultaVista = useVistaFinanciera(
    !mensual && idA !== idB && !companyContextLoading && !companyContextUnavailable,
    empresaActiva.id, vista, periodoDe(idB), periodoDe(idA),
  )
  const datosVista = consultaVista.datos

  const comparisonKey = `${empresaActiva.id}:${idA}:${idB}`
  const comparison = !mensual
    ? datosVista && comparacionDeVista(datosVista)
    : comparisonState?.key === comparisonKey ? comparisonState.value : null
  const comparisonError = mensual && comparisonErrorKey === comparisonKey
  const comparisonLoading = !mensual ? consultaVista.cargando : Boolean(idA && idB && idA !== idB && !comparison && !comparisonError)

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    if (!mensual || !idA || !idB || idA === idB) return
    let cancelled = false
    getCompanyFinancialRecordComparison(empresaActiva.id, idA, idB)
      .then((result) => {
        if (!cancelled) setComparisonState({ key: comparisonKey, value: result })
      })
      .catch(() => {
        if (!cancelled) setComparisonErrorKey(comparisonKey)
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, idA, idB, comparisonKey, comparisonRetry, mensual, companyContextLoading, companyContextUnavailable])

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

  const rangoA = datosVista && textoRango(datosVista.referencia.desde, datosVista.referencia.hasta)
  const rangoB = datosVista && textoRango(datosVista.actual.desde, datosVista.actual.hasta)

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Migas etiqueta="Indicadores" actual="Comparar indicadores" to="/app/indicadores" />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Comparar indicadores</h1>
        {comparison && (
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            {datosVista && !mensual
              ? `${vista} ${rangoA} frente a ${rangoB}`
              : `${formatPeriodo(comparison.periodo_a.periodo)} (v${comparison.periodo_a.version}) frente a ${formatPeriodo(comparison.periodo_b.periodo)} (v${comparison.periodo_b.version})`}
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

      <BarraVista vista={vista} onCambio={setVista} nota={mensual ? null : datosVista && notaComparacion(datosVista)} error={consultaVista.error} onReintentar={consultaVista.reintentar} />

      <Card as="section">
        <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2">
          <div>
            <label htmlFor="comparison-period-a" className="mb-1.5 block text-[12.5px] font-semibold text-ink-700">{mensual ? 'Periodo A' : `Periodo A: ${vista} hasta`}</label>
            <select id="comparison-period-a" value={idA} onChange={(event) => setSelection({ companyId: empresaActiva.id, idA: event.target.value, idB })} className="min-h-11 w-full rounded-md border border-line bg-card px-2.5 text-[14px]">
              {opciones.map((record) => <option key={record.id} value={record.id}>{etiqueta(record.id)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="comparison-period-b" className="mb-1.5 block text-[12.5px] font-semibold text-ink-700">{mensual ? 'Periodo B' : `Periodo B: ${vista} hasta`}</label>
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

      {comparisonLoading && <p role="status" className="text-sm text-ink-500">{mensual ? 'Cargando resultados y benchmarks vigentes…' : `Calculando el ${vista}…`}</p>}
      {comparisonError && (
        <button type="button" onClick={() => setComparisonRetry((attempt) => attempt + 1)} className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700">
          Reintentar comparación
        </button>
      )}
      {comparison && <ResultadoComparacion comparison={comparison} etiquetaA={(!mensual && rangoA) || etiqueta(idA)} etiquetaB={(!mensual && rangoB) || etiqueta(idB)} mensual={mensual} />}
    </section>
  )
}

function ResultadoComparacion({
  comparison,
  etiquetaA,
  etiquetaB,
  mensual,
}: {
  comparison: FinancialIndicatorComparison
  etiquetaA: string
  etiquetaB: string
  /** El semáforo, los umbrales y el benchmark solo valen para un cierre mensual. */
  mensual: boolean
}) {
  const hayBenchmark = comparison.indicadores.some((row) => row.benchmark !== null)
  const comparables = comparison.indicadores.filter((row) => row.comparable)
  const columnas: DataTableColumna<FilaComparacion>[] = [
    {
      id: 'indicador',
      titulo: 'Indicador',
      valorOrden: (row) => row.nombre,
      render: (row) => <span className="font-medium text-ink-900">{row.nombre}</span>,
    },
    { id: 'a', titulo: 'Periodo A', alinear: 'fin', valorOrden: (row) => numeroDe(row.a.valor), render: (row) => <span className="num">{formatValor(numeroDe(row.a.valor), unidadViz(row.a.unidad))}</span> },
    { id: 'b', titulo: 'Periodo B', alinear: 'fin', valorOrden: (row) => numeroDe(row.b.valor), render: (row) => <span className="num font-semibold">{formatValor(numeroDe(row.b.valor), unidadViz(row.b.unidad))}</span> },
    {
      id: 'variacion',
      titulo: 'Variación',
      alinear: 'fin',
      valorOrden: (row) => numeroDe(row.variacion_porcentual),
      render: (row) => {
        const v = row.comparable ? numeroDe(row.variacion) : null
        const pct = numeroDe(row.variacion_porcentual)
        if (v === null) return <span className="text-ink-500">—</span>
        return (
          <span className="num">
            {formatDelta({ valor: v }, unidadViz(row.b.unidad))}
            {pct !== null && <span className="ml-1 text-ink-500">({formatDelta({ valor: pct }, 'PORCENTAJE').replace('pp', '%')})</span>}
          </span>
        )
      },
    },
    {
      id: 'comparabilidad',
      titulo: 'Comparabilidad',
      render: (row) => row.comparable
        ? <span className="text-ink-500">Misma regla</span>
        : <span className="max-w-[260px] text-[12px] text-amber-deep dark:text-amber-brand">{row.motivo_no_comparable ?? 'No se pueden comparar estos resultados.'}</span>,
    },
    ...(mensual ? [{
      id: 'reglas',
      titulo: 'Reglas guardadas',
      render: (row: FilaComparacion) => (
        <details className="min-w-[180px] text-[11px] text-ink-500">
          <summary className="cursor-pointer font-medium">Ver fórmulas y referencias</summary>
          <span className="mt-1 block break-words">A · v{row.a.version_formula}: {formulaLegible(row.a.formula) || 'fórmula no disponible'}</span>
          <span className="block">Semáforo A: {row.a.umbral_bueno ?? '—'} / {row.a.umbral_regular ?? '—'} · corte {row.a.fecha_corte ?? 'no disponible'}</span>
          <span className="mt-1 block break-words">B · v{row.b.version_formula}: {formulaLegible(row.b.formula) || 'fórmula no disponible'}</span>
          <span className="block">Semáforo B: {row.b.umbral_bueno ?? '—'} / {row.b.umbral_regular ?? '—'} · corte {row.b.fecha_corte ?? 'no disponible'}</span>
        </details>
      ),
    },
    { id: 'semaforo', titulo: 'Semáforo B', render: (row: FilaComparacion) => <SemaforoChip semaforo={semaforoDe(row.b.valor, row.b.semaforo, row.b.estado_calculo)} /> }] : []),
  ]
  if (hayBenchmark) {
    columnas.push({
      id: 'benchmark',
      titulo: 'Referencia sectorial B',
      alinear: 'fin',
      render: (row) => (
        <span className="text-ink-700">
          <span className="block">{formatBenchmark(row)}</span>
          {row.benchmark && <span className="block text-[11px] text-ink-500">{row.benchmark.fuente} · {formatPeriodo(row.benchmark.periodo_referencia)}</span>}
        </span>
      ),
    })
  }

  return (
    <>
      <Card as="section" padding="lg" aria-labelledby="dumbbell-titulo">
        <div className="flex items-center gap-1.5">
          <h2 id="dumbbell-titulo" className="text-[16px] font-semibold">Qué cambió entre los dos periodos</h2>
          <AyudaInfo tema="Comparar indicadores" texto={AYUDA_INDICADORES.comparar} />
        </div>
        <p className="mt-1 text-[13px] text-ink-500">Variación de cada indicador respecto a {etiquetaA}, en una escala común. El color dice si el cambio es bueno para la empresa.</p>
        <div className="mt-4">
          {comparables.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-500">
              No hay indicadores con reglas equivalentes para mostrar su variación. Revisa el motivo en el detalle.
            </p>
          ) : (
          <DumbbellChart
            etiquetaA={etiquetaA}
            etiquetaB={etiquetaB}
            filas={FACTORES.flatMap((factor) => comparables.filter((row) => row.factor === factor)).map((row) => ({
              id: row.codigo,
              nombre: row.nombre,
              a: row.a.estado_calculo === 'CALCULADO' ? numeroDe(row.a.valor) : null,
              b: row.b.estado_calculo === 'CALCULADO' ? numeroDe(row.b.valor) : null,
              unidad: unidadViz(row.unidad),
              mejorSiMayor: row.mejor_si_mayor,
            }))}
          />
          )}
        </div>
      </Card>
      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold">Detalle por indicador</h2>
        {hayBenchmark && <p className="mt-1 text-[12px] text-ink-500">El benchmark usa el cluster, tamaño y vigencia del periodo B. No extrapolamos valores fuera de P10–P90.</p>}
        <div className="mt-3">
          <DataTable caption="Indicadores del periodo A y B" columnas={columnas} filas={comparison.indicadores} claveFila={(row) => row.codigo} />
        </div>
      </Card>
    </>
  )
}
