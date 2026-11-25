import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getCompanyFinancialIndicators,
  getCompanyFinancialIndicatorHistory,
  getCompanyFinancialRecordComparison,
  getMyFinancialRecords,
  type FinancialDraftRecord,
  type FinancialIndicatorComparison,
  type FinancialIndicatorHistoryRecord,
  type PersistedFinancialIndicator,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { useIndicadoresPrincipales } from './useIndicadoresPrincipales'
import type { FactorIndicador, IndicadorCalculado } from '@/portal/types'
import { calcularIndicadores } from '@/portal/financiero/calculo'
import { calcularSaludDesdeIndicadores, calcularSaludFinanciera } from './salud-local'
import { formatPeriodo, formatPorcentaje } from '@/portal/financiero/formato'
import { registroDesdeBorrador } from '@/portal/financiero/wizard-steps'
import { DESCRIPCION_INDICADOR } from './descripciones'
import { RentabilidadHistoricaChart } from './RentabilidadHistoricaChart'
import { LiquidezHistoricaChart } from './LiquidezHistoricaChart'
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleCheck, Droplet, Gauge, GitCompareArrows, HelpCircle, Settings2, ShieldCheck, TrendingUp } from 'lucide-react'
import { Card } from '@/portal/components/Card'

const FACTOR_LABEL: Record<FactorIndicador, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}

const FACTOR_ICON: Record<FactorIndicador, typeof TrendingUp> = {
  LIQUIDEZ: Droplet,
  SOLVENCIA: ShieldCheck,
  GESTION: Gauge,
  RENTABILIDAD: TrendingUp,
}


const ESPECIALIDAD_POR_FACTOR: Record<FactorIndicador, string> = {
  LIQUIDEZ: 'Contador',
  SOLVENCIA: 'Asesor financiero',
  GESTION: 'Contador',
  RENTABILIDAD: 'Asesor financiero',
}

function formatVariacion(dif: number, unidad: IndicadorCalculado['unidad']): string {
  switch (unidad) {
    case 'PORCENTAJE':
      return `${dif >= 0 ? '+' : ''}${(dif * 100).toFixed(1)} pp`
    case 'DIAS':
      return `${dif >= 0 ? '+' : ''}${Math.round(dif)} días`
    default:
      return `${dif >= 0 ? '+' : ''}${dif.toFixed(2)}`
  }
}

const SEMAFORO_TEXTO: Record<IndicadorCalculado['semaforo'], string> = {
  VERDE: 'Saludable',
  AMARILLO: 'Atención',
  ROJO: 'En riesgo',
  NO_DISPONIBLE: 'No disponible',
}

const SEMAFORO_CHIP: Record<IndicadorCalculado['semaforo'], string> = {
  VERDE: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  AMARILLO: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  ROJO: 'bg-destructive/12 text-destructive',
  NO_DISPONIBLE: 'bg-surface text-ink-500',
}

function trazoPuntaje(puntaje: number): string {
  if (puntaje >= 80) return 'stroke-emerald-brand'
  if (puntaje >= 60) return 'stroke-navy-500'
  if (puntaje >= 40) return 'stroke-amber-brand'
  return 'stroke-destructive'
}

/** Anillo de puntaje 0–100; la barra se llena una vez al entrar. */
function AnilloSalud({ puntaje }: { puntaje: number }) {
  const radio = 52
  const circ = 2 * Math.PI * radio
  const valor = Math.max(0, Math.min(100, puntaje))
  return (
    <svg viewBox="0 0 128 128" className="size-36 -rotate-90" aria-hidden="true">
      <circle cx="64" cy="64" r={radio} fill="none" strokeWidth="12" className="stroke-surface" />
      <circle
        cx="64"
        cy="64"
        r={radio}
        fill="none"
        strokeWidth="12"
        strokeLinecap="round"
        className={`${trazoPuntaje(valor)} transition-[stroke-dashoffset] duration-700 ease-out`}
        strokeDasharray={circ}
        strokeDashoffset={circ * (1 - valor / 100)}
      />
    </svg>
  )
}

function colorPuntaje(puntaje: number): string {
  if (puntaje >= 80) return 'bg-emerald-brand'
  if (puntaje >= 60) return 'bg-navy-500'
  if (puntaje >= 40) return 'bg-amber-brand'
  return 'bg-destructive'
}

export function IndicadoresScreen() {
  const navigate = useNavigate()
  const {
    empresaActiva,
    registrosFinancieros,
    companyContextLoading,
    companyContextUnavailable,
  } = usePortalData()
  const { codigos: codigosPrincipales } = useIndicadoresPrincipales()

  const [registrosPersistidos, setRegistrosPersistidos] = useState<{
    companyId: string
    rows: ReturnType<typeof registroDesdeBorrador>[]
  } | null>(null)
  const [registrosApiError, setRegistrosApiError] = useState(false)
  const [registrosRetry, setRegistrosRetry] = useState(0)
  const [historyPersisted, setHistoryPersisted] = useState<{
    companyId: string
    rows: FinancialIndicatorHistoryRecord[]
  } | null>(null)
  const [historyApiError, setHistoryApiError] = useState(false)
  const [historyRetry, setHistoryRetry] = useState(0)
  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getMyFinancialRecords()
      .then((rows: FinancialDraftRecord[]) => {
        if (!cancelled) {
          setRegistrosPersistidos({
            companyId: empresaActiva.id,
            rows: rows.map(registroDesdeBorrador),
          })
          setRegistrosApiError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRegistrosPersistidos(null)
          setRegistrosApiError(true)
        }
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, companyContextLoading, companyContextUnavailable, registrosRetry])

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getCompanyFinancialIndicatorHistory(empresaActiva.id)
      .then((rows) => {
        if (!cancelled) {
          setHistoryPersisted({ companyId: empresaActiva.id, rows })
          setHistoryApiError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHistoryPersisted(null)
          setHistoryApiError(true)
        }
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, companyContextLoading, companyContextUnavailable, historyRetry])

  const registros = registrosPersistidos?.companyId === empresaActiva.id
    ? registrosPersistidos.rows
    : registrosFinancieros[empresaActiva.id] ?? []
  const elegibles = [...registros]
    .filter((r) => r.estado === 'VIGENTE' || r.estado === 'REEMPLAZADO')
    .sort((a, b) => b.periodo.localeCompare(a.periodo) || b.version - a.version)

  const [periodoId, setPeriodoId] = useState(elegibles[0]?.id ?? '')
  const registro = elegibles.find((r) => r.id === periodoId) ?? elegibles[0]
  const anterior = registro
    ? [...registros]
        .filter((r) => r.estado === 'VIGENTE' && r.periodo < registro.periodo)
        .sort((a, b) => b.periodo.localeCompare(a.periodo))[0]
    : undefined
  const [indicadoresPersistidos, setIndicadoresPersistidos] = useState<{
    recordId: string
    rows: PersistedFinancialIndicator[]
  } | null>(null)
  const [indicadoresApiErrorRecordId, setIndicadoresApiErrorRecordId] = useState<string | null>(null)
  const [indicadoresRetry, setIndicadoresRetry] = useState(0)
  const [comparacionPersistida, setComparacionPersistida] = useState<{
    key: string
    value: FinancialIndicatorComparison
  } | null>(null)
  const [comparisonApiError, setComparisonApiError] = useState(false)
  const [comparisonRetry, setComparisonRetry] = useState(0)

  const selectedRecordId = registro?.id
  useEffect(() => {
    if (!selectedRecordId || !/^[0-9a-f-]{36}$/i.test(selectedRecordId)) return
    let cancelled = false
    getCompanyFinancialIndicators(empresaActiva.id, selectedRecordId)
      .then((rows) => {
        if (!cancelled) {
          setIndicadoresApiErrorRecordId(null)
          setIndicadoresPersistidos({ recordId: selectedRecordId, rows })
        }
      })
      .catch(() => {
        if (!cancelled) setIndicadoresApiErrorRecordId(selectedRecordId)
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, selectedRecordId, indicadoresRetry])

  const previousRecordId = anterior?.id
  const comparisonKey = previousRecordId && selectedRecordId
    ? `${empresaActiva.id}:${previousRecordId}:${selectedRecordId}`
    : ''
  const comparisonLoading = Boolean(
    anterior && comparacionPersistida?.key !== comparisonKey && !comparisonApiError,
  )
  useEffect(() => {
    if (!previousRecordId || !selectedRecordId || previousRecordId === selectedRecordId) return
    let cancelled = false
    getCompanyFinancialRecordComparison(empresaActiva.id, previousRecordId, selectedRecordId)
      .then((value) => {
        if (!cancelled) {
          setComparacionPersistida({ key: comparisonKey, value })
          setComparisonApiError(false)
        }
      })
      .catch(() => {
        if (!cancelled) setComparisonApiError(true)
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, previousRecordId, selectedRecordId, comparisonKey, comparisonRetry])

  if (!registro) {
    return (
      <section className="flex flex-col gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Indicadores financieros</h1>
          {registrosApiError ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-brand/40 bg-amber-brand/10 p-3 text-sm text-ink-900">
              <span>No pudimos cargar los periodos financieros.</span>
              <button type="button" onClick={() => setRegistrosRetry((attempt) => attempt + 1)} className="font-semibold underline">
                Reintentar
              </button>
            </div>
          ) : (
            <p className="mt-1.5 text-[14.5px] text-ink-700">
              {empresaActiva.nombre} todavía no tiene periodos financieros cargados.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/financiero/nuevo')}
          className="min-h-11 w-fit rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white"
        >
          Nueva carga financiera
        </button>
      </section>
    )
  }

  const indicadoresLocales = calcularIndicadores(registro)
  const persistedRows = indicadoresPersistidos?.recordId === registro.id ? indicadoresPersistidos.rows : null
  const indicadores = persistedRows !== null && persistedRows !== undefined
    ? persistedRows.flatMap((row) => {
        const local = indicadoresLocales.find((item) => item.codigo === row.codigo)
        if (!local) return []
        const valor = row.valor === null ? local.valor : Number(row.valor)
        const valorFormateado = row.valor === null
          ? 'No disponible'
          : row.unidad === 'PORCENTAJE'
            ? formatPorcentaje(valor)
            : row.unidad === 'DIAS'
              ? `${Math.round(valor)} días`
              : row.unidad === 'VECES'
                ? `${valor.toFixed(2)}x`
                : valor.toFixed(2)
        return [{
          ...local,
          valor,
          valorFormateado,
          semaforo: row.valor === null || row.semaforo === null
            ? 'NO_DISPONIBLE' as const
            : row.semaforo,
          nombre: row.nombre,
        }]
      })
    : indicadoresLocales
  const principales = codigosPrincipales
    .map((codigo) => indicadores.find((i) => i.codigo === codigo))
    .filter((i): i is NonNullable<typeof i> => Boolean(i))

  const variacionTexto = (codigo: string, mejorSiMayor: boolean, unidad: IndicadorCalculado['unidad'], unavailable = false) => {
    if (unavailable) return { texto: 'No disponible', fg: 'text-ink-500', sube: null as boolean | null }
    if (!anterior) return { texto: 'Sin periodo anterior', fg: 'text-ink-500', sube: null }
    if (comparisonLoading) return { texto: 'Cargando variación histórica…', fg: 'text-ink-500', sube: null }
    const comparison = comparacionPersistida?.key === comparisonKey
      ? comparacionPersistida.value.indicadores.find((row) => row.codigo === codigo)
      : undefined
    if (!comparison || comparison.variacion === null) {
      return { texto: 'No disponible', fg: 'text-ink-500', sube: null }
    }
    const dif = Number(comparison.variacion)
    if (!Number.isFinite(dif)) return { texto: 'No disponible', fg: 'text-ink-500', sube: null }
    const favorable = mejorSiMayor ? dif >= 0 : dif <= 0
    return {
      texto: `${formatVariacion(dif, unidad)} vs. periodo anterior`,
      fg: favorable ? 'text-emerald-deep dark:text-emerald-brand' : 'text-destructive',
      sube: dif >= 0,
    }
  }

  const salud = persistedRows
    ? calcularSaludDesdeIndicadores(persistedRows.map((row) => ({
        factor: row.factor,
        semaforo: row.semaforo ?? 'NO_DISPONIBLE',
      })))
    : calcularSaludFinanciera(registro)
  const rojos = indicadores.filter((i) => i.semaforo === 'ROJO')
  const amarillos = indicadores.filter((i) => i.semaforo === 'AMARILLO').slice(0, 3)
  const atender = [
    ...rojos.map((i) => ({ i, nivel: 'riesgo' as const })),
    ...amarillos.map((i) => ({ i, nivel: 'atencion' as const })),
  ]
  const irAMarketplace = () => navigate('/app/marketplace')

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Indicadores financieros</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">Cómo está tu empresa y qué conviene atender.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card pl-3 pr-1 text-[13px] text-ink-500 focus-within:ring-2 focus-within:ring-navy-500/40">
            Periodo
            <select
              value={registro.id}
              onChange={(e) => setPeriodoId(e.target.value)}
              className="min-h-10 cursor-pointer bg-transparent pr-1 text-[13.5px] font-semibold text-ink-900 focus:outline-none"
            >
              {elegibles.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatPeriodo(r.periodo)} (v{r.version})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => navigate('/app/indicadores/comparar')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            <GitCompareArrows className="size-4" aria-hidden="true" />
            Comparar periodos
          </button>
        </div>
      </div>

      {(registrosApiError || historyApiError || comparisonApiError || indicadoresApiErrorRecordId === registro.id) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-brand/40 bg-amber-brand/10 p-3 text-sm text-ink-900">
          <span>{registrosApiError
            ? 'No pudimos cargar los registros guardados. La vista local es provisional.'
            : historyApiError
              ? 'No pudimos cargar el historial de indicadores guardados.'
              : comparisonApiError
                ? 'No pudimos cargar la variación histórica guardada.'
                : 'No pudimos verificar los indicadores guardados. Los valores visibles son una vista provisional.'}</span>
          <button
            type="button"
            onClick={() => registrosApiError
              ? setRegistrosRetry((attempt) => attempt + 1)
              : historyApiError
                ? setHistoryRetry((attempt) => attempt + 1)
                : comparisonApiError
                  ? setComparisonRetry((attempt) => attempt + 1)
                  : setIndicadoresRetry((attempt) => attempt + 1)}
            className="font-semibold underline"
          >
            Reintentar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,22rem)_1fr]">
        <Card as="section" aria-labelledby="salud-titulo" className="flex flex-col rounded-2xl p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="salud-titulo" className="text-[16px] font-semibold">Salud financiera</h2>
            <span className="text-[12.5px] text-ink-500">{formatPeriodo(registro.periodo)}</span>
          </div>
          <div className="relative mx-auto mt-3 grid place-items-center">
            <AnilloSalud puntaje={salud.puntaje} />
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <span className="num block font-display text-[40px] font-bold leading-none text-ink-900">{Math.round(salud.puntaje)}</span>
                <span className="mt-1 block text-[13px] font-semibold text-ink-700">{salud.etiqueta}</span>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2.5">
            {salud.factores.map((f) => (
              <div key={f.factor} className="flex items-center gap-3">
                <span className="w-[88px] flex-none text-[13px] font-medium text-ink-700">{FACTOR_LABEL[f.factor]}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface">
                  <span className={`block h-full rounded-full ${colorPuntaje(f.puntaje)}`} style={{ width: `${Math.round(f.puntaje)}%` }} />
                </span>
                <span className="num w-8 flex-none text-right text-[13px] font-semibold">{Math.round(f.puntaje)}</span>
                <span className="w-9 flex-none text-right text-[11.5px] text-ink-500" title="Peso en el puntaje">{Math.round(f.peso * 100)}%</span>
              </div>
            ))}
          </div>
        </Card>

        <section aria-labelledby="principales-titulo" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2 id="principales-titulo" className="text-[16px] font-semibold">Indicadores principales</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigate('/app/indicadores/principales')}
                aria-label="Cambiar indicadores principales"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-ink-700 hover:bg-surface"
              >
                <Settings2 className="size-4" aria-hidden="true" />
                <span className="sm:hidden">Personalizar</span>
                <span className="hidden sm:inline">Cambiar indicadores principales</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/app/indicadores/todos')}
                aria-label="Ver todos los indicadores"
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-[13px] font-semibold text-navy-600 hover:bg-navy-100 dark:text-navy-100 dark:hover:bg-white/10"
              >
                <span className="sm:hidden">Ver todos</span>
                <span className="hidden sm:inline">Ver todos los indicadores</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="stagger-children grid flex-1 grid-cols-1 gap-3.5 sm:grid-cols-2">
            {principales.map((i) => {
              const unavailable = i.semaforo === 'NO_DISPONIBLE'
              const variacion = variacionTexto(i.codigo, i.mejorSiMayor, i.unidad, unavailable)
              const FactorIcon = FACTOR_ICON[i.factor]
              const Flecha = variacion.sube === null ? null : variacion.sube ? ArrowUpRight : ArrowDownRight
              return (
                <Card key={i.codigo} className="flex flex-col gap-2.5 rounded-2xl p-4.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700" aria-hidden="true">
                        <FactorIcon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 text-[14.5px] font-semibold leading-snug">{i.nombre}</h3>
                        <span className="text-[12px] text-ink-500">{FACTOR_LABEL[i.factor]}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      title={DESCRIPCION_INDICADOR[i.codigo]}
                      aria-label={`Qué es ${i.nombre}`}
                      className="grid size-8 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-surface"
                    >
                      <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mt-auto flex items-end justify-between gap-2">
                    <span className={`num font-display text-[32px] font-bold leading-none ${unavailable ? 'text-ink-500' : 'text-ink-900'}`}>
                      {i.valorFormateado}
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${SEMAFORO_CHIP[i.semaforo]}`}>
                      {SEMAFORO_TEXTO[i.semaforo]}
                    </span>
                  </div>
                  <span className={`inline-flex items-center gap-1 text-[13px] font-semibold ${variacion.fg}`}>
                    {Flecha && <Flecha className="size-4" aria-hidden="true" />}
                    {variacion.texto}
                  </span>
                </Card>
              )
            })}
          </div>
        </section>
      </div>

      <Card as="section" aria-labelledby="atender-titulo" className="rounded-2xl p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="atender-titulo" className="text-[16px] font-semibold">Qué atender</h2>
          {atender.length > 0 && (
            <span className="text-[12.5px] text-ink-500">
              {rojos.length} en riesgo · {amarillos.length} para vigilar
            </span>
          )}
        </div>
        {atender.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-[13.5px] text-ink-700">
            <CircleCheck className="size-4 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
            Sin alertas ni recomendaciones para este periodo.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {atender.map(({ i, nivel }) => (
              <li key={i.codigo} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold uppercase tracking-wide ${
                    nivel === 'riesgo' ? 'bg-destructive/12 text-destructive' : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
                  }`}
                >
                  {nivel === 'riesgo' ? 'Riesgo' : 'Vigilar'}
                </span>
                <p className="min-w-0 flex-1 basis-[16rem] text-[13.5px] leading-snug text-ink-900">
                  <span className="font-semibold">{i.nombre}</span> está en{' '}
                  <span className="num font-semibold">{i.valorFormateado}</span>
                  {nivel === 'riesgo' ? ', fuera del rango saludable.' : ', cerca del límite saludable.'}
                </p>
                <button
                  type="button"
                  onClick={irAMarketplace}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-navy-700 transition-colors hover:bg-surface dark:text-white"
                >
                  {nivel === 'riesgo' ? `Buscar ${ESPECIALIDAD_POR_FACTOR[i.factor]}` : 'Buscar profesional'}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <RentabilidadHistoricaChart historial={historyPersisted?.companyId === empresaActiva.id ? historyPersisted.rows : []} />
        <LiquidezHistoricaChart historial={historyPersisted?.companyId === empresaActiva.id ? historyPersisted.rows : []} />
      </div>
    </section>
  )
}
