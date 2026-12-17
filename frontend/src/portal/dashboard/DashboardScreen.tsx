import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, FlaskConical, Plus, RotateCcw, TriangleAlert /* , Wallet (CAJA OCULTA) */ } from 'lucide-react'
import { getCompanyDashboard, getCompanyDiagnostic, type CompanyDashboard, type CompanyDiagnostic, type FinancialPeriodView } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { usePortalData } from '@/portal/PortalDataContext'
import { BarraVista } from '@/portal/vista/BarraVista'
import { notaDe, type Vista } from '@/portal/vista/periodos'
import { useVista } from '@/portal/vista/useVista'
import { useVistaFinanciera } from '@/portal/vista/useVistaFinanciera'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { DesempenoFinanciero, HealthHero, KpiTile, Reveal, SemaforoHeatmap, Skeleton, formatMesLargo } from '@/portal/viz'
import { celdasSemaforo, kpisDashboard, obligacionesDashboard, saludFinanciera, tendenciaFinanciera } from './modelo'
import { ObligacionesPanel } from './ObligacionesPanel'
import { EvidenciaDiagnostico } from './EvidenciaDiagnostico'
import { AYUDA_DASHBOARD } from './ayudas-campos'

function Saludo({
  nombre,
  empresa,
  periodo,
  calidadDatos,
  acciones = false,
}: {
  nombre: string
  empresa: string
  periodo?: string | null
  calidadDatos?: CompanyDashboard['financial']['latest_data_quality']
  acciones?: boolean
}) {
  const navigate = useNavigate()
  return (
    <header className="flex flex-wrap items-end justify-between gap-3.5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Hola, {nombre}</h1>
        <p className="mt-1 max-w-[62ch] text-[15px] leading-relaxed text-ink-700">
          {periodo
            ? <>Así está {empresa} al cierre de <span className="font-medium text-ink-900">{formatMesLargo(periodo)}</span>.</>
            : <>Este es el estado financiero y tributario de {empresa} hoy.</>}
          {calidadDatos && (
            <> <span className="font-medium text-ink-500">{calidadDatos === 'SIN_ACTIVIDAD_CONFIRMADA' ? 'Mes sin actividad declarado.' : 'Cierre confirmado.'}</span></>
          )}
        </p>
      </div>
      {acciones && (
        <div className="flex flex-wrap gap-2">
          {/* CAJA OCULTA: ver la nota en routes/empresa.tsx para reactivarla.
          <button
            type="button"
            onClick={() => navigate('/app/caja')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            <Wallet className="size-4" />
            Ver caja
          </button>
          */}
          <button
            type="button"
            onClick={() => navigate('/app/simulador')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            <FlaskConical className="size-4" aria-hidden="true" />
            Simular escenario
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/financiero/nuevo')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy-600 px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-navy-700"
          >
            <Plus className="size-4" aria-hidden="true" />
            Cargar periodo
          </button>
        </div>
      )}
    </header>
  )
}

/** Lo único que exige acción hoy: una obligación vencida. Aparece solo si existe. */
function AvisoVencidas({ dashboard, hoy }: { dashboard: CompanyDashboard; hoy: Date }) {
  const navigate = useNavigate()
  const vencidas = obligacionesDashboard(dashboard, hoy).filter((o) => o.estado === 'VENCIDA')
  if (vencidas.length === 0) return null
  const primera = vencidas[0]!
  const dias = Math.abs(primera.dias)
  return (
    <section
      aria-label="Obligaciones vencidas"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3.5"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-destructive/15 text-destructive" aria-hidden="true">
        <TriangleAlert className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1 basis-[min(100%,16rem)]">
        <p className="text-[14px] font-semibold text-ink-900">
          {vencidas.length === 1 ? 'Tienes una obligación vencida' : `Tienes ${vencidas.length} obligaciones vencidas`}
        </p>
        <p className="text-[13px] text-ink-700">
          {primera.nombre} venció hace {dias} {dias === 1 ? 'día' : 'días'} ({primera.vence}).
        </p>
      </div>
      <button
        type="button"
        onClick={() => navigate('/app/obligaciones')}
        className="inline-flex min-h-10 w-full items-center justify-center gap-1 rounded-lg bg-destructive px-3.5 text-[13px] font-semibold text-white hover:opacity-90 sm:w-auto"
      >
        Revisar obligaciones
        <ArrowRight className="size-4" aria-hidden="true" />
      </button>
    </section>
  )
}

function AvisoError({ titulo, texto, accion, onReintentar, nombreAccesible }: {
  titulo: string
  texto: string
  accion: string
  onReintentar: () => void
  nombreAccesible?: string
}) {
  return (
    <div
      role="alert"
      aria-label={nombreAccesible}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-brand/40 bg-amber-soft px-4 py-3 text-amber-deep"
    >
      <div className="flex items-start gap-2.5">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <h2 className="text-[14px] font-semibold text-ink-900">{titulo}</h2>
          <p className="text-[13px] text-ink-700">{texto}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onReintentar}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-card px-3.5 text-[13px] font-semibold text-ink-900 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out-strong)] active:scale-[0.97]"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        {accion}
      </button>
    </div>
  )
}

/** Esqueleto con la forma final del dashboard: sin saltos de layout al llegar los datos (H9). */
function DashboardCargando({ nombre }: { nombre: string }) {
  return (
    <section data-motion="propio" role="status" aria-label="Cargando el resumen" className="flex flex-col gap-6">
      <Saludo nombre={nombre} empresa="tu empresa" />
      <HealthHero estado="SIN_DATOS" puntaje={null} conteo={{ VERDE: 0, AMARILLO: 0, ROJO: 0, NO_DISPONIBLE: 0, NO_INTERPRETABLE: 0 }} cargando />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <KpiTile key={i} titulo="indicador" valor={null} unidad="MONEDA" cargando />)}
      </div>
      <div className="rounded-xl border border-line bg-card p-5"><Skeleton alto={300} /></div>
    </section>
  )
}

/** Salud financiera: depende solo de `/diagnostic`, así sigue visible aunque falle `/dashboard`. */
function BloqueSalud({ diagnostico, cargando }: { diagnostico: CompanyDiagnostic | null; cargando: boolean }) {
  const salud = useMemo(() => saludFinanciera(diagnostico), [diagnostico])
  return (
    <Reveal>
      <HealthHero {...salud} cargando={cargando} ayudaTema="Salud financiera" ayudaTexto={AYUDA_DASHBOARD.saludFinanciera} />
      {diagnostico && <p className="mt-2 px-1 text-[12px] text-ink-500">{diagnostico.disclaimer}</p>}
    </Reveal>
  )
}

const AYUDAS_KPI = [AYUDA_DASHBOARD.ingresosMes, AYUDA_DASHBOARD.utilidadNeta, AYUDA_DASHBOARD.capitalTrabajo, AYUDA_DASHBOARD.vencimiento]

function Contenido({
  dashboard,
  diagnostico,
  diagnosticoCargando,
  hoy,
  vistaTour,
}: {
  dashboard: CompanyDashboard
  diagnostico: CompanyDiagnostic | null
  diagnosticoCargando: boolean
  hoy: Date
  /** Solo en el modo Tour: comparación ficticia, sin consultar al servidor. */
  vistaTour?: (vista: Vista, hoy: Date) => FinancialPeriodView
}) {
  const navigate = useNavigate()
  const [vista, setVista] = useVista()
  const corte = dashboard.financial.latest_period
  const consulta = useVistaFinanciera(!vistaTour, dashboard.company_id, vista, corte)
  const datos = useMemo(() => vistaTour?.(vista, hoy) ?? consulta.datos, [vistaTour, vista, hoy, consulta.datos])
  const kpis = useMemo(() => kpisDashboard(dashboard, hoy, vista, datos), [dashboard, hoy, vista, datos])
  const tendencia = useMemo(() => tendenciaFinanciera(dashboard), [dashboard])
  const obligaciones = useMemo(() => obligacionesDashboard(dashboard, hoy), [dashboard, hoy])
  const celdas = useMemo(() => celdasSemaforo(diagnostico), [diagnostico])

  return (
    <>
      {corte && (
        <BarraVista vista={vista} onCambio={setVista} nota={datos && notaDe(datos)} error={consulta.error} onReintentar={consulta.reintentar} />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, i) => (
          <Reveal key={i} orden={i} className="flex">
            <div className="flex w-full flex-col [&>*]:flex-1">
              <KpiTile
                {...kpi}
                cargando={vista !== 'MES' && i < 2 && consulta.cargando}
                ayudaTema={kpi.titulo}
                ayudaTexto={AYUDAS_KPI[i]}
              />
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal>
        <DesempenoFinanciero
          titulo="Desempeño financiero"
          ayudaTema="Desempeño financiero"
          ayudaTexto={AYUDA_DASHBOARD.desempeno}
          descripcion="Ingresos, gastos, utilidad y margen de cada periodo confirmado"
          serie={{
            periodos: tendencia.periodos,
            ingresos: tendencia.series[0]!.valores,
            gastos: tendencia.series[1]!.valores,
            utilidad: tendencia.series[2]!.valores,
            ingresosAnioAnterior: tendencia.ingresosAnioAnterior,
          }}
          mensajeVacio={tendencia.periodos.length === 0
            ? 'Todavía no hay periodos financieros confirmados para mostrar.'
            : 'Confirma otro periodo financiero para ver la evolución.'}
        />
      </Reveal>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[3fr_2fr]">
        <Reveal>
          <section aria-labelledby="semaforo-titulo" className="flex h-full flex-col gap-4 rounded-xl border border-line bg-card p-5">
            <header className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 id="semaforo-titulo" className="text-[16px] font-semibold text-ink-900">Indicadores por factor</h2>
                  <AyudaInfo tema="Indicadores por factor" texto={AYUDA_DASHBOARD.indicadoresPorFactor} />
                </div>
                <p className="mt-0.5 text-[13px] text-ink-500">Cada cuadro es un indicador; pasa el cursor o enfócalo para ver su valor.</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/app/indicadores')}
                className="rounded-md px-1 text-[13px] font-semibold text-navy-500 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                Ver todos
              </button>
            </header>
            {diagnosticoCargando ? (
              <Skeleton alto={180} />
            ) : celdas.length === 0 ? (
              <p role="status" className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[14px] text-ink-500">
                No hay indicadores guardados para mostrar.
              </p>
            ) : (
              <SemaforoHeatmap celdas={celdas} onSeleccionar={() => navigate('/app/indicadores/todos')} />
            )}
          </section>
        </Reveal>
        <Reveal orden={1} className="h-full">
          <ObligacionesPanel obligaciones={obligaciones} />
        </Reveal>
      </div>

      {diagnostico && <EvidenciaDiagnostico diagnostico={diagnostico} />}
    </>
  )
}

export function DashboardScreen() {
  const { user } = useAuth()
  const {
    empresaActiva,
    isReadOnlyTour,
    tourData,
    companyContextUnavailable,
    companyContextLoading,
  } = usePortalData()
  const [snapshot, setSnapshot] = useState<{ companyId: string; value: CompanyDashboard } | null>(null)
  const [errorCompanyId, setErrorCompanyId] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [diagnosticSnapshot, setDiagnosticSnapshot] = useState<{ companyId: string; value: CompanyDiagnostic } | null>(null)
  const [diagnosticErrorCompanyId, setDiagnosticErrorCompanyId] = useState<string | null>(null)
  const [diagnosticRetryCount, setDiagnosticRetryCount] = useState(0)
  const [hoy] = useState(() => new Date())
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

  const tour = useMemo(() => (tourData ? { dashboard: tourData.dashboardTour(hoy), diagnostico: tourData.diagnosticoTour(hoy) } : null), [tourData, hoy])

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

  if (tour) {
    return (
      <section data-motion="propio" className="flex flex-col gap-6">
        <Saludo nombre={firstName} empresa={empresaActiva.nombre} periodo={tour.dashboard.financial.latest_period} calidadDatos={tour.dashboard.financial.latest_data_quality} />
        <AvisoVencidas dashboard={tour.dashboard} hoy={hoy} />
        <BloqueSalud diagnostico={tour.diagnostico} cargando={false} />
        <Contenido dashboard={tour.dashboard} diagnostico={tour.diagnostico} diagnosticoCargando={false} hoy={hoy} vistaTour={tourData?.vistaTour} />
      </section>
    )
  }

  const current = snapshot?.companyId === empresaActiva.id ? snapshot.value : null
  const currentDiagnostic = diagnosticSnapshot?.companyId === empresaActiva.id ? diagnosticSnapshot.value : null
  const diagnosticFailed = diagnosticErrorCompanyId === empresaActiva.id
  const failed = errorCompanyId === empresaActiva.id

  if (!current && !failed) return <DashboardCargando nombre={firstName} />

  return (
    <section data-motion="propio" className="flex flex-col gap-6">
      <Saludo nombre={firstName} empresa={empresaActiva.nombre} periodo={current?.financial.latest_period} calidadDatos={current?.financial.latest_data_quality} acciones />
      {!failed && current && <AvisoVencidas dashboard={current} hoy={hoy} />}

      {diagnosticFailed && (
        <AvisoError
          nombreAccesible="diagnostic-load-error"
          titulo="No pudimos cargar la evidencia diagnóstica"
          texto="El resto del resumen sigue disponible."
          accion="Reintentar diagnóstico"
          onReintentar={() => {
            setDiagnosticErrorCompanyId(null)
            setDiagnosticRetryCount((attempt) => attempt + 1)
          }}
        />
      )}

      {failed && (
        <AvisoError
          titulo="No pudimos cargar el dashboard"
          texto="Comprueba tu conexión e intenta cargar los datos de nuevo."
          accion="Reintentar"
          onReintentar={() => {
            setErrorCompanyId(null)
            setRetryCount((attempt) => attempt + 1)
          }}
        />
      )}

      {!diagnosticFailed && <BloqueSalud diagnostico={currentDiagnostic} cargando={!currentDiagnostic} />}

      {!failed && current && (
        <Contenido
          dashboard={current}
          diagnostico={currentDiagnostic}
          diagnosticoCargando={!currentDiagnostic && !diagnosticFailed}
          hoy={hoy}
        />
      )}
    </section>
  )
}
