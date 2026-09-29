import { useEffect, useState } from 'react'
import { CalendarClock, ShieldCheck, TriangleAlert, TrendingUp, Wallet } from 'lucide-react'
import { getCompanyDashboard, getCompanyDiagnostic, type CompanyDashboard, type CompanyDiagnostic } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { AlertBox } from '@/portal/components/AlertBox'
import { KpiCard } from '@/portal/components/KpiCard'
import type { ChartSeriesPoint, Indicador, Kpi, Obligacion } from '@/portal/types'
import { usePortalData } from '@/portal/PortalDataContext'
import { chartSeries as tourChart, indicadores as tourIndicators, kpis as tourKpis, obligaciones as tourObligations } from '@/portal/data/semilla-portal'
import { formatPeriodo } from '@/portal/financiero/formato'
import { FinancialChart } from './FinancialChart'
import { IndicatorsTable } from './IndicatorsTable'
import { ObligationsTable } from './ObligationsTable'
import { Card } from '@/portal/components/Card'

function formatAmount(value: string | null): string {
  if (value === null) return 'Sin datos'
  const [integer, decimal = ''] = value.split('.')
  const grouped = new Intl.NumberFormat('es-EC').format(BigInt(integer))
  const cents = /[1-9]/.test(decimal) ? `,${decimal.padEnd(2, '0')}` : ''
  return `$${grouped}${cents}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, day!)).toLocaleDateString('es-EC', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
}

function trendData(snapshot: CompanyDashboard): ChartSeriesPoint[] {
  return snapshot.financial.trend.map((point) => ({
    label: formatPeriodo(point.period).slice(0, 3),
    ingresos: Number(point.income) / 1000,
    gastos: Number(point.expenses) / 1000,
    utilidad: Number(point.net_income) / 1000,
  }))
}

function dashboardIndicators(snapshot: CompanyDashboard): Indicador[] {
  return snapshot.indicators.map((item) => {
    const value = item.value === null ? null : Number(item.value)
    const isPercent = item.unit === 'PORCENTAJE'
    const semaphore = item.semaphore
    const tone = semaphore === 'VERDE'
      ? 'positivo'
      : semaphore === 'AMARILLO'
        ? 'atencion'
        : semaphore === 'ROJO'
          ? 'critico'
          : 'neutro'
    return {
      id: item.code,
      nombre: item.name,
      valor: value === null || !Number.isFinite(value)
        ? '—'
        : isPercent
          ? `${(value * 100).toFixed(1)}`
          : value.toFixed(2),
      unidad: isPercent ? '%' : item.unit === 'RATIO' ? 'veces' : item.unit ?? '',
      tendencia: item.trend ?? undefined,
      estado: semaphore === 'VERDE'
        ? 'Saludable'
        : semaphore === 'AMARILLO'
          ? 'Atención'
          : semaphore === 'ROJO'
            ? 'En riesgo'
            : 'No disponible',
      tono: tone,
    }
  })
}

function dashboardObligations(snapshot: CompanyDashboard): Obligacion[] {
  return snapshot.obligations.items.map((item) => ({
    id: item.id,
    nombre: item.name,
    periodo: formatPeriodo(item.period),
    vence: formatDate(item.due_date),
    monto: item.estimated_amount === null ? '—' : formatAmount(item.estimated_amount),
    estado: item.status === 'VENCIDA'
      ? 'Vencida'
      : item.status === 'PROXIMA'
        ? 'Próxima'
        : 'Pendiente',
    tono: item.status === 'VENCIDA' ? 'critico' : item.status === 'PROXIMA' ? 'atencion' : 'neutro',
  }))
}

function dashboardKpis(snapshot: CompanyDashboard): Kpi[] {
  const latestPeriod = snapshot.financial.latest_period
  const percentChange = snapshot.kpis.income_change_percent
  const overdue = snapshot.obligations.items.some((item) => item.status === 'VENCIDA')
  const nextObligation = snapshot.kpis.next_obligation
  const nextDue = nextObligation ? formatDate(nextObligation.due_date) : null
  const dueInDays = nextObligation
    ? Math.ceil((Date.parse(`${nextObligation.due_date}T00:00:00Z`) - Date.now()) / 86_400_000)
    : null

  return [
    {
      id: 'ingresos',
      titulo: 'Ingresos del periodo',
      valor: formatAmount(snapshot.kpis.monthly_income),
      sub: latestPeriod ? formatPeriodo(latestPeriod) : 'Sin registro financiero confirmado',
      icon: Wallet,
      badge: percentChange === null
        ? undefined
        : { texto: `${Number(percentChange) > 0 ? '+' : ''}${percentChange}%`, tono: Number(percentChange) >= 0 ? 'positivo' : 'critico' },
    },
    {
      id: 'obligaciones',
      titulo: 'Obligaciones próximas',
      valor: String(snapshot.obligations.upcoming_count),
      sub: snapshot.obligations.upcoming_count === 0 ? 'Sin vencimientos próximos' : 'Vencen en los próximos 30 días',
      icon: ShieldCheck,
      badge: overdue ? { texto: 'Vencida', tono: 'critico' } : undefined,
    },
    {
      id: 'capital',
      titulo: 'Capital de trabajo',
      valor: formatAmount(snapshot.kpis.working_capital),
      sub: 'Activo corriente menos pasivo corriente',
      icon: TrendingUp,
    },
    {
      id: 'vencimiento',
      titulo: 'Próximo vencimiento',
      valor: nextDue ?? 'Sin fecha',
      sub: nextObligation?.name ?? 'No hay obligaciones próximas registradas',
      icon: CalendarClock,
      badge: dueInDays === null
        ? undefined
        : { texto: dueInDays < 0 ? `Vencida hace ${Math.abs(dueInDays)} días` : `${dueInDays} días`, tono: dueInDays < 0 ? 'critico' : 'atencion' },
    },
  ]
}

function DiagnosticCard({
  diagnostic,
  loading,
  failed,
  onRetry,
}: {
  diagnostic: CompanyDiagnostic | null
  loading: boolean
  failed: boolean
  onRetry: () => void
}) {
  return (
    <Card as="section" aria-labelledby="diagnostico-evidencia-titulo" className="flex flex-col gap-3.5">
      <div>
        <h2 id="diagnostico-evidencia-titulo" className="text-[16px] font-semibold">Diagnóstico basado en evidencia</h2>
        <p className="mt-1 text-[12.5px] text-ink-500">Resultados guardados del último periodo confirmado.</p>
      </div>
      {loading && <p role="status" className="text-sm text-ink-700">Cargando cobertura diagnóstica…</p>}
      {failed && (
        <div role="alert" aria-label="diagnostic-load-error" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <span>No pudimos cargar la evidencia diagnóstica.</span>
          <button type="button" onClick={onRetry} className="font-semibold underline">Reintentar diagnóstico</button>
        </div>
      )}
      {!loading && !failed && diagnostic?.status === 'NO_FINANCIAL_DATA' && (
        <p className="text-sm text-ink-700">Confirma un registro financiero para ver la cobertura diagnóstica.</p>
      )}
      {!loading && !failed && diagnostic?.status === 'REGLAS_NO_VALIDADA' && (
        <>
          <div className="rounded-lg bg-surface p-3.5">
            <p className="text-sm font-semibold text-ink-900">
              {diagnostic.coverage.percentage === null
                ? 'Sin indicadores disponibles'
                : `${Number(diagnostic.coverage.percentage).toFixed(2)}% de indicadores con valor disponible`}
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-700">
              {diagnostic.coverage.available_indicators} de {diagnostic.coverage.total_indicators} indicadores tienen un valor guardado.
            </p>
          </div>
          <p className="text-sm font-semibold text-ink-900">No se generó un puntaje de salud</p>
          <p className="text-[12.5px] leading-relaxed text-ink-700">
            Las reglas de evaluación y los pesos requieren validación. Las fortalezas, riesgos y recomendaciones profesionales no se estiman hasta entonces.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink-700">
            <span>Indicadores favorables: {diagnostic.strengths.length}</span>
            <span>Indicadores en riesgo: {diagnostic.risks.length}</span>
            <span>Revisión profesional: no configurada</span>
          </div>
          <ul aria-label="Evidencia financiera" className="divide-y divide-line rounded-lg border border-line">
            {diagnostic.evidence.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12px]">
                <span className="font-semibold text-ink-900">{item.codigo}</span>
                <span className="text-ink-700">{item.nombre}</span>
                <span className="ml-auto text-ink-500">
                  {item.valor === null ? 'No disponible' : `${item.valor} · ${item.semaforo ?? 'Sin umbral'}`}
                </span>
                <span className="w-full text-[11px] text-ink-500">Fórmula v{item.formula_version}: {item.formula}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {diagnostic && <p className="text-[11.5px] leading-relaxed text-ink-500">{diagnostic.disclaimer}</p>}
    </Card>
  )
}

export function DashboardScreen() {
  const { user } = useAuth()
  const {
    empresaActiva,
    isReadOnlyTour,
    companyContextUnavailable,
    companyContextLoading,
  } = usePortalData()
  const [snapshot, setSnapshot] = useState<{ companyId: string; value: CompanyDashboard } | null>(null)
  const [errorCompanyId, setErrorCompanyId] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [diagnosticSnapshot, setDiagnosticSnapshot] = useState<{ companyId: string; value: CompanyDiagnostic } | null>(null)
  const [diagnosticErrorCompanyId, setDiagnosticErrorCompanyId] = useState<string | null>(null)
  const [diagnosticRetryCount, setDiagnosticRetryCount] = useState(0)
  const firstName = user?.nombres.split(' ')[0] ?? ''

  useEffect(() => {
    if (isReadOnlyTour || companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getCompanyDashboard(empresaActiva.id)
      .then((value) => {
        if (!cancelled) {
          setSnapshot({ companyId: empresaActiva.id, value })
          setErrorCompanyId(null)
        }
      })
      .catch(() => {
        if (!cancelled) setErrorCompanyId(empresaActiva.id)
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, isReadOnlyTour, companyContextLoading, companyContextUnavailable, retryCount])

  useEffect(() => {
    if (isReadOnlyTour || companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getCompanyDiagnostic(empresaActiva.id)
      .then((value) => {
        if (!cancelled) {
          setDiagnosticSnapshot({ companyId: empresaActiva.id, value })
          setDiagnosticErrorCompanyId(null)
        }
      })
      .catch(() => {
        if (!cancelled) setDiagnosticErrorCompanyId(empresaActiva.id)
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, isReadOnlyTour, companyContextLoading, companyContextUnavailable, diagnosticRetryCount])

  if (companyContextUnavailable || companyContextLoading) {
    return (
      <section role="status" className="rounded-xl border border-line bg-card p-6">
        <h1 className="font-display text-2xl font-bold text-ink-900">Hola, {firstName}</h1>
        <p className="mt-2 text-sm text-ink-700">
          {companyContextLoading
            ? 'Estamos verificando el contexto de tu empresa.'
            : 'No mostramos datos de demostración hasta confirmar el modo Tour con el servidor.'}
        </p>
      </section>
    )
  }

  if (isReadOnlyTour) {
    return (
      <section className="flex flex-col gap-5">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Hola, {firstName}</h1>
          <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-700">
            Este es el estado financiero y tributario de {empresaActiva.nombre} hoy.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {tourKpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
        </div>
        <FinancialChart data={tourChart} />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <IndicatorsTable indicadores={tourIndicators} />
          <ObligationsTable obligaciones={tourObligations} />
        </div>
      </section>
    )
  }

  const current = snapshot?.companyId === empresaActiva.id ? snapshot.value : null
  const currentDiagnostic = diagnosticSnapshot?.companyId === empresaActiva.id ? diagnosticSnapshot.value : null
  const diagnosticFailed = diagnosticErrorCompanyId === empresaActiva.id
  const failed = errorCompanyId === empresaActiva.id
  if (!current && !failed) {
    return (
      <section role="status" className="flex flex-col gap-4">
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Hola, {firstName}</h1>
        <p className="rounded-xl border border-line bg-card p-6 text-sm text-ink-700">Cargando el resumen de {empresaActiva.nombre}…</p>
      </section>
    )
  }

  const kpis = current ? dashboardKpis(current) : []
  const chart = current ? trendData(current) : []
  const indicators = current ? dashboardIndicators(current) : []
  const obligations = current ? dashboardObligations(current) : []

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Hola, {firstName}</h1>
        <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-700">
          Este es el estado financiero y tributario de {empresaActiva.nombre} hoy.
        </p>
      </div>

      <DiagnosticCard
        diagnostic={currentDiagnostic}
        loading={!currentDiagnostic && !diagnosticFailed}
        failed={diagnosticFailed}
        onRetry={() => {
          setDiagnosticErrorCompanyId(null)
          setDiagnosticRetryCount((attempt) => attempt + 1)
        }}
      />

      {failed && (
        <div role="alert">
          <AlertBox icon={TriangleAlert} tono="atencion">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">No pudimos cargar el dashboard</h2>
                <span>Comprueba tu conexión e intenta cargar los datos de nuevo.</span>
              </div>
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  setErrorCompanyId(null)
                  setRetryCount((attempt) => attempt + 1)
                }}
              >
                Reintentar
              </button>
            </div>
          </AlertBox>
        </div>
      )}

      {!failed && current && (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
          </div>

          <FinancialChart data={chart} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <IndicatorsTable indicadores={indicators} />
            <ObligationsTable obligaciones={obligations} />
          </div>
        </>
      )}
    </section>
  )
}
