import { useEffect, useId, useState, type ReactNode } from 'react'
import { ArrowLeft, CircleCheck, TriangleAlert } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  getCompanyFinancialIndicators,
  getCompanyFinancialRecord,
  getCompanyFinancialRecordHistory,
  type FinancialRecordVersion,
  type PersistedFinancialIndicator,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { Badge } from '@/portal/components/Badge'
import type { FactorIndicador, RegistroFinanciero, SemaforoIndicador } from '@/portal/types'
import {
  activoCorriente,
  activoNoCorriente,
  activoTotal,
  balanceCuadrado,
  calcularDiagnostico,
  calcularIndicadores,
  gastosTotales,
  pasivoCorriente,
  pasivoNoCorriente,
  patrimonio,
  pasivoTotal,
  utilidadNeta,
} from './calculo'
import { StackedBar100, formatValor } from '@/portal/viz'
import { SemaforoChip } from '@/portal/viz/charts/SemaforoChip'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_FINANCIERO_VISTAS } from './ayudas-vistas'
import { formatPeriodo, formatUSD } from './formato'
import { CODIGO_POR_CAMPO, PASOS_CAMPOS, registroDesdeBorrador } from './wizard-steps'
import { numeroDe, semaforoDe, unidadViz } from '@/portal/indicadores/viz-model'

const SEMAFORO_BADGE: Record<SemaforoIndicador, string> = {
  VERDE: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  AMARILLO: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  ROJO: 'bg-destructive/12 text-destructive',
  NO_DISPONIBLE: 'bg-surface text-ink-500',
  NO_INTERPRETABLE: 'bg-surface text-ink-500',
}

const SEMAFORO_LABEL: Record<SemaforoIndicador, string> = {
  VERDE: 'Saludable',
  AMARILLO: 'Atención',
  ROJO: 'En riesgo',
  NO_DISPONIBLE: 'No disponible',
  NO_INTERPRETABLE: 'No interpretable',
}

const ESTADO_BADGE: Record<RegistroFinanciero['estado'], string> = {
  BORRADOR: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  VIGENTE: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  REEMPLAZADO: 'bg-surface text-ink-700',
}

/** Los cuatro ratios que resumen el balance; los mismos que destaca la vista del equipo. */
const RATIOS_DESTACADOS = ['LIQ_01', 'SOL_01', 'REN_04', 'REN_08']

type Paso = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
type TabKey = 'balance' | 'resultados' | 'flujo' | 'indicadores' | 'diagnostico'
type VersionHistorial = {
  id: string
  version: number
  estado: RegistroFinanciero['estado']
  observaciones?: string
  reemplazadoEn: string | null
  sustituidoPorVersion: number | null
}

function fechaSustitucion(value: string): string {
  return new Date(value).toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Guayaquil',
  })
}

function cierreUtilizable(registro: RegistroFinanciero): boolean {
  return registro.estado !== 'BORRADOR' && registro.cierreCompleto !== false && registro.periodoCerrado !== false
}

/** Bloque de cuentas con su total opcional al pie. */
function Bloque({
  titulo,
  pasos,
  registro,
  total,
}: {
  titulo: string
  pasos: Paso[]
  registro: RegistroFinanciero
  total?: { label: string; valor: number }
}) {
  return (
    <section className="flex flex-col rounded-xl border border-line bg-card">
      <h3 className="border-b border-line px-4 py-2.5 text-[14px] font-semibold text-ink-900">{titulo}</h3>
      <dl className="flex flex-1 flex-col px-4 py-1.5">
        {pasos.flatMap((paso) => PASOS_CAMPOS[paso]).map((campo) => (
          <div key={campo.key} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-[13px] text-ink-700">{campo.label}</dt>
            <dd className={`num text-[13.5px] font-semibold ${(registro[campo.key] as number) < 0 ? 'text-destructive' : 'text-ink-900'}`}>
              {registro.cierreCompleto === false && registro.valores?.[CODIGO_POR_CAMPO[campo.key]] === undefined
                ? 'Sin dato'
                : formatUSD(registro[campo.key] as number)}
            </dd>
          </div>
        ))}
      </dl>
      {total && cierreUtilizable(registro) && (
        <div className="flex items-baseline justify-between gap-3 rounded-b-xl border-t border-line bg-surface/60 px-4 py-2.5">
          <span className="text-[13px] font-semibold text-ink-900">{total.label}</span>
          <span className={`num text-[15px] font-bold ${total.valor < 0 ? 'text-destructive' : 'text-ink-900'}`}>{formatUSD(total.valor)}</span>
        </div>
      )}
    </section>
  )
}

function sumar(registro: RegistroFinanciero, pasos: Paso[]): number {
  return pasos.flatMap((paso) => PASOS_CAMPOS[paso]).reduce((acc, campo) => acc + (Number(registro[campo.key]) || 0), 0)
}

function FinanciamientoPatrimonioNegativo({ registro }: { registro: RegistroFinanciero }) {
  const equity = patrimonio(registro)
  const liabilities = pasivoTotal(registro)
  const assets = activoTotal(registro)

  return (
    <section role="group" aria-label="Financiamiento con patrimonio negativo" className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface/60 p-3.5">
      <p className="text-[12.5px] leading-relaxed text-ink-700">
        El patrimonio es negativo; se muestra con su signo para que el gráfico no lo presente como una fuente positiva de financiamiento.
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
        <dt className="text-ink-700">Pasivos</dt>
        <dd className="num text-right font-semibold text-ink-900">{formatUSD(liabilities)}</dd>
        <dt className="text-ink-700">Patrimonio (déficit)</dt>
        <dd className="num text-right font-semibold text-destructive">{formatUSD(equity)}</dd>
        <dt className="font-semibold text-ink-900">Pasivos + patrimonio</dt>
        <dd className="num text-right font-semibold text-ink-900">{formatUSD(liabilities + equity)}</dd>
        <dt className="font-semibold text-ink-900">Activo total</dt>
        <dd className="num text-right font-semibold text-ink-900">{formatUSD(assets)}</dd>
      </dl>
    </section>
  )
}

function Panel({ id, labelledBy, children }: { id: string; labelledBy: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={id} aria-labelledby={labelledBy} className="animate-safe-step">
      {children}
    </div>
  )
}

const FACTOR_LABEL: Record<FactorIndicador, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}


export function DetalleRegistroScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { empresaActiva, registrosFinancieros, companyContextLoading, companyContextUnavailable, isReadOnlyTour } = usePortalData()

  const registros = registrosFinancieros[empresaActiva.id] ?? []
  const local = registros.find((r) => r.id === id)
  const [remoto, setRemoto] = useState<RegistroFinanciero | null>(null)
  const [error, setError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [historialRemoto, setHistorialRemoto] = useState<{
    recordId: string
    rows: FinancialRecordVersion[]
  } | null>(null)
  const [historialCargando, setHistorialCargando] = useState(false)
  const [historialError, setHistorialError] = useState(false)
  const [historialRetry, setHistorialRetry] = useState(0)
  const [indicadoresGuardados, setIndicadoresGuardados] = useState<{
    recordId: string
    rows: PersistedFinancialIndicator[]
  } | null>(null)
  const [indicadoresError, setIndicadoresError] = useState(false)
  const [indicadoresRetry, setIndicadoresRetry] = useState(0)
  const registro = local ?? (remoto?.id === id ? remoto : undefined)
  const [tab, setTab] = useState<TabKey>('balance')
  const tabsId = useId()

  useEffect(() => {
    if (!id || companyContextLoading || companyContextUnavailable || local) return
    let cancelled = false
    getCompanyFinancialRecord(empresaActiva.id, id)
      .then((response) => {
        if (!cancelled) setRemoto(registroDesdeBorrador(response))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => { cancelled = true }
  }, [id, empresaActiva.id, local, retryCount, companyContextLoading, companyContextUnavailable])

  useEffect(() => {
    if (
      !registro
      || registro.estado === 'BORRADOR'
      || isReadOnlyTour
      || companyContextLoading
      || companyContextUnavailable
      || !/^[0-9a-f-]{36}$/i.test(registro.id)
    ) return
    let cancelled = false
    setHistorialCargando(true)
    setHistorialError(false)
    getCompanyFinancialRecordHistory(empresaActiva.id, registro.id)
      .then((rows) => {
        if (!cancelled) setHistorialRemoto({ recordId: registro.id, rows })
      })
      .catch(() => {
        if (!cancelled) setHistorialError(true)
      })
      .finally(() => {
        if (!cancelled) setHistorialCargando(false)
      })
    return () => { cancelled = true }
  }, [
    registro?.id,
    registro?.estado,
    empresaActiva.id,
    companyContextLoading,
    companyContextUnavailable,
    isReadOnlyTour,
    historialRetry,
  ])

  useEffect(() => {
    if (
      !registro
      || !cierreUtilizable(registro)
      || isReadOnlyTour
      || companyContextLoading
      || companyContextUnavailable
      || !/^[0-9a-f-]{36}$/i.test(registro.id)
    ) {
      setIndicadoresGuardados(null)
      setIndicadoresError(false)
      return
    }
    let cancelled = false
    getCompanyFinancialIndicators(empresaActiva.id, registro.id)
      .then((rows) => {
        if (!cancelled) {
          setIndicadoresGuardados({ recordId: registro.id, rows })
          setIndicadoresError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIndicadoresGuardados(null)
          setIndicadoresError(true)
        }
      })
    return () => { cancelled = true }
  }, [
    registro?.id,
    registro?.estado,
    registro?.cierreCompleto,
    registro?.periodoCerrado,
    empresaActiva.id,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
    indicadoresRetry,
  ])

  if (companyContextLoading) {
    return <p role="status" className="py-6 text-sm text-ink-500">Verificando empresa activa…</p>
  }

  if (companyContextUnavailable) {
    return (
      <section role="alert" className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Registro financiero</h1>
        <p className="text-[14px] text-destructive">No pudimos verificar tu empresa activa. Vuelve a intentarlo desde Estados financieros.</p>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  if (!registro && id && !error) {
    return <p role="status" className="py-6 text-sm text-ink-500">Cargando registro financiero…</p>
  }

  if (!registro && error) {
    return (
      <section role="alert" className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Registro financiero</h1>
        <p className="text-[14px] text-destructive">No pudimos cargar este registro. Comprueba tu conexión e intenta de nuevo.</p>
        <button
          type="button"
          onClick={() => { setError(false); setRetryCount((attempt) => attempt + 1) }}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Reintentar
        </button>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  if (!registro) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Registro financiero</h1>
        <p className="text-[14px] text-ink-700">No se encontró ese registro financiero.</p>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  const usable = cierreUtilizable(registro)
  const indicadoresLocales = usable ? calcularIndicadores(registro) : []
  const filasGuardadas = indicadoresGuardados?.recordId === registro.id ? indicadoresGuardados.rows : null
  const indicadores = !usable
    ? []
    : isReadOnlyTour
      ? indicadoresLocales
      : filasGuardadas?.map((row) => {
          // El backend es la fuente: un indicador nuevo del catálogo se muestra aunque el
          // frontend no lo conozca; lo local solo completa datos que la fila no trae.
          const local = indicadoresLocales.find((item) => item.codigo === row.codigo)
          const valor = numeroDe(row.valor)
          return {
            codigo: row.codigo,
            factor: row.factor,
            mejorSiMayor: row.mejor_si_mayor ?? local?.mejorSiMayor ?? true,
            nombre: row.nombre,
            unidad: row.unidad ?? local?.unidad ?? null,
            valor,
            valorFormateado: valor === null
              ? row.estado_calculo === 'NO_INTERPRETABLE' ? 'No interpretable' : 'Sin dato'
              : formatValor(valor, unidadViz(row.unidad)),
            semaforo: semaforoDe(row.valor, row.semaforo, row.estado_calculo),
          }
        }) ?? []
  const rojos = indicadores.filter((item) => item.semaforo === 'ROJO')
  const verdes = indicadores.filter((item) => item.semaforo === 'VERDE')
  const diagnostico = !usable
    ? ['Este registro tiene datos faltantes o corresponde a un periodo abierto; no se calcularon indicadores.']
    : isReadOnlyTour
      ? calcularDiagnostico(registro)
      : filasGuardadas === null
        ? [indicadoresError
            ? 'No pudimos cargar los indicadores guardados de este cierre.'
            : 'Cargando los indicadores guardados de este cierre…']
        : [
            `Resumen del cierre: ${rojos.length === 0 ? 'ningún indicador está en zona de riesgo.' : `${rojos.length} indicador(es) están en zona de riesgo.`}`,
            ...(verdes.length > 0 ? [`Principal fortaleza: ${verdes[0]!.nombre} en ${verdes[0]!.valorFormateado}.`] : []),
            ...(rojos.length > 0 ? [`Principal riesgo: ${rojos[0]!.nombre} en ${rojos[0]!.valorFormateado}.`] : []),
            ...(!balanceCuadrado(registro) ? ['El balance de este registro no cuadra; revisa los valores cargados.'] : []),
          ]
  const versionesLocales = registros
    .filter((r) => r.periodo === registro.periodo)
    .sort((a, b) => a.version - b.version)
  const versionesHistorial: VersionHistorial[] = historialRemoto?.recordId === registro.id
    ? historialRemoto.rows.map((version) => ({
        id: version.id,
        version: version.version,
        estado: version.estado,
        reemplazadoEn: version.reemplazado_en,
        sustituidoPorVersion: version.sustituido_por_version,
      }))
    : versionesLocales.map((version, index) => ({
        id: version.id,
        version: version.version,
        estado: version.estado,
        observaciones: version.observaciones,
        reemplazadoEn: version.estado === 'REEMPLAZADO' ? version.updatedAt : null,
        sustituidoPorVersion: version.estado === 'REEMPLAZADO'
          ? versionesLocales[index + 1]?.version ?? null
          : null,
      }))
  const otrasVersiones = versionesHistorial.filter((version) => version.id !== registro.id)

  const cuadrado = usable && balanceCuadrado(registro)
  const resumen = [
    { label: 'Activo total', valor: usable ? activoTotal(registro) : null },
    { label: 'Pasivo total', valor: usable ? pasivoTotal(registro) : null },
    { label: 'Patrimonio', valor: usable ? patrimonio(registro) : null },
    { label: 'Utilidad neta', valor: usable ? utilidadNeta(registro) : null },
  ]
  const enRiesgo = indicadores.filter((i) => i.semaforo === 'ROJO').length
  const TABS: { key: TabKey; label: string }[] = [
    { key: 'balance', label: 'Balance general' },
    { key: 'resultados', label: 'Resultados' },
    { key: 'flujo', label: 'Flujo y complementario' },
    { key: 'indicadores', label: `Indicadores (${indicadores.length})` },
    { key: 'diagnostico', label: 'Diagnóstico y versiones' },
  ]
  const tabId = (key: TabKey) => `${tabsId}-tab-${key}`
  const panelId = (key: TabKey) => `${tabsId}-panel-${key}`

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <button
            type="button"
            onClick={() => navigate('/app/financiero')}
            className="inline-flex items-center gap-1.5 rounded text-[13px] font-semibold text-navy-600 hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Estados financieros
          </button>
          <h1 className="mt-1.5 text-[28px] font-bold leading-tight">{formatPeriodo(registro.periodo)}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${ESTADO_BADGE[registro.estado]}`}>
              {registro.estado}
            </span>
            <span className="text-[13px] text-ink-500">v{registro.version} · solo lectura</span>
            {registro.estado !== 'BORRADOR' && registro.cierreCompleto === false && (
              <Badge className="bg-amber-brand/15 text-amber-deep dark:text-amber-brand">Datos incompletos</Badge>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
                !usable ? 'bg-surface text-ink-500' : cuadrado ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand' : 'bg-destructive/12 text-destructive'
              }`}
            >
              {usable && (cuadrado ? <CircleCheck className="size-3.5" aria-hidden="true" /> : <TriangleAlert className="size-3.5" aria-hidden="true" />)}
              {!usable ? 'Sin validar' : cuadrado ? 'Balance cuadrado' : 'Balance descuadrado'}
            </span>
          </div>
        </div>
        {registro.estado === 'BORRADOR' && (
          <button
            type="button"
            onClick={() => navigate(`/app/financiero/${registro.id}/editar`)}
            className="min-h-11 rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-navy-700"
          >
            Continuar carga
          </button>
        )}
      </div>

      {!usable && (
        <p role="status" className="rounded-xl border border-amber-brand/40 bg-amber-brand/10 px-4 py-3.5 text-[13.5px] leading-relaxed text-ink-900">
          {registro.cierreCompleto === false
            ? 'Este registro antiguo tiene información faltante. SAFE lo conserva en el historial, pero no lo usa para calcular indicadores ni resumir tu situación financiera.'
            : 'Este periodo todavía no es un cierre utilizable. Puedes guardar los datos, pero SAFE no los usará en los cálculos hasta que el mes cierre y se complete la información.'}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {resumen.map((item) => (
          <div key={item.label} className="rounded-2xl border border-line bg-card px-4 py-3.5">
            <dt className="text-[12.5px] font-semibold text-ink-500">{item.label}</dt>
            <dd className={`num mt-1 font-display text-[22px] font-bold leading-tight ${item.valor !== null && item.valor < 0 ? 'text-destructive' : 'text-ink-900'}`}>
              {item.valor === null ? 'Sin dato' : formatUSD(item.valor)}
            </dd>
          </div>
        ))}
      </dl>

      <div>
        <div
          role="tablist"
          aria-label="Secciones del registro"
          className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
        >
          {TABS.map((t) => {
            const activo = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={tabId(t.key)}
                aria-selected={activo}
                aria-controls={panelId(t.key)}
                tabIndex={activo ? 0 : -1}
                onClick={() => setTab(t.key)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                  const i = TABS.findIndex((x) => x.key === tab)
                  const next = TABS[(i + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!
                  setTab(next.key)
                  document.getElementById(tabId(next.key))?.focus()
                }}
                className={`relative -mb-px shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                  activo ? 'border-navy-600 text-ink-900 dark:border-navy-100' : 'border-transparent text-ink-500 hover:text-ink-900'
                }`}
              >
                {t.label}
                {t.key === 'indicadores' && enRiesgo > 0 && (
                  <span className="ml-1.5 rounded-full bg-destructive/12 px-1.5 py-0.5 text-[11px] text-destructive">{enRiesgo} en riesgo</span>
                )}
              </button>
            )
          })}
        </div>

        <div className="pt-4">
          {tab === 'balance' && (
            <Panel id={panelId('balance')} labelledBy={tabId('balance')}>
              <section aria-labelledby="composicion-titulo" className="mb-3.5 rounded-xl border border-line bg-card p-4">
                <div className="flex items-center gap-1.5">
                  <h3 id="composicion-titulo" className="text-[14px] font-semibold text-ink-900">Composición del balance</h3>
                  <AyudaInfo tema="Composición del balance" texto={AYUDA_FINANCIERO_VISTAS.composicionBalance} />
                </div>
                {usable ? <>
                <div className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <StackedBar100
                    titulo="Activos"
                    segmentos={[
                      { id: 'corriente', etiqueta: 'Activo corriente', valor: activoCorriente(registro) },
                      { id: 'no-corriente', etiqueta: 'Activo no corriente', valor: activoNoCorriente(registro) },
                    ]}
                  />
                  {patrimonio(registro) < 0 ? (
                    <FinanciamientoPatrimonioNegativo registro={registro} />
                  ) : (
                    <StackedBar100
                      titulo="Cómo se financian"
                      segmentos={[
                        { id: 'pasivo-corriente', etiqueta: 'Pasivo corriente', valor: pasivoCorriente(registro) },
                        { id: 'pasivo-no-corriente', etiqueta: 'Pasivo no corriente', valor: pasivoNoCorriente(registro) },
                        { id: 'patrimonio', etiqueta: 'Patrimonio', valor: patrimonio(registro) },
                      ]}
                    />
                  )}
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3.5 lg:grid-cols-4">
                  {RATIOS_DESTACADOS
                    .map((codigo) => indicadores.find((i) => i.codigo === codigo))
                    .filter((i) => i !== undefined)
                    .map((i) => (
                      <div key={i.codigo} className="flex flex-col gap-1">
                        <dt className="text-[12px] text-ink-500">{i.nombre}</dt>
                        <dd className="flex flex-wrap items-center gap-2">
                          <span className="num font-display text-[20px] font-semibold text-ink-900">{i.valorFormateado}</span>
                          <SemaforoChip semaforo={i.semaforo} />
                        </dd>
                      </div>
                    ))}
                </dl>
                </> : <p className="mt-3 text-[13px] text-ink-700">La composición y los indicadores aparecerán cuando el cierre tenga datos completos.</p>}
              </section>
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
                <Bloque titulo="Activo" pasos={[2]} registro={registro} total={{ label: 'Activo total', valor: activoTotal(registro) }} />
                <Bloque titulo="Pasivo" pasos={[3]} registro={registro} total={{ label: 'Pasivo total', valor: pasivoTotal(registro) }} />
                <Bloque titulo="Patrimonio" pasos={[4]} registro={registro} total={{ label: 'Patrimonio total', valor: patrimonio(registro) }} />
              </div>
            </Panel>
          )}
          {tab === 'resultados' && (
            <Panel id={panelId('resultados')} labelledBy={tabId('resultados')}>
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
                <Bloque titulo="Ingresos" pasos={[5]} registro={registro} />
                <Bloque titulo="Costos y gastos" pasos={[6, 7]} registro={registro} total={{ label: 'Costos y gastos totales', valor: gastosTotales(registro) }} />
                <section className="flex flex-col justify-center gap-1 rounded-xl border border-line bg-surface/60 px-4 py-4">
                  <span className="text-[13px] font-semibold text-ink-500">Utilidad neta del periodo</span>
                  <span className={`num font-display text-[28px] font-bold ${usable && utilidadNeta(registro) < 0 ? 'text-destructive' : 'text-ink-900'}`}>
                    {usable ? formatUSD(utilidadNeta(registro)) : 'Sin dato'}
                  </span>
                </section>
              </div>
            </Panel>
          )}
          {tab === 'flujo' && (
            <Panel id={panelId('flujo')} labelledBy={tabId('flujo')}>
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                <Bloque titulo="Flujo de efectivo" pasos={[8]} registro={registro} total={{ label: 'Flujo neto', valor: sumar(registro, [8]) }} />
                <Bloque titulo="Complementario" pasos={[9]} registro={registro} />
              </div>
            </Panel>
          )}
          {tab === 'indicadores' && (
            <Panel id={panelId('indicadores')} labelledBy={tabId('indicadores')}>
              <div className="mb-2 flex items-center gap-1.5 text-[13px] text-ink-500">
                Calculados con los valores de este periodo
                <AyudaInfo tema="Indicadores calculados" texto={AYUDA_FINANCIERO_VISTAS.indicadoresCalculados} />
              </div>
              <div className="overflow-x-auto rounded-xl border border-line bg-card">
                <table className="w-full min-w-[560px] border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-ink-500">
                      <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Indicador</th>
                      <th scope="col" className="px-2 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Factor</th>
                      <th scope="col" className="px-2 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide">Valor</th>
                      <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide">Semáforo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indicadores.map((i) => (
                      <tr key={i.codigo} className="border-t border-line">
                        <td className="px-4 py-2">
                          <span className="font-medium text-ink-900">{i.nombre}</span>
                          <span className="ml-2 font-mono text-[11px] text-ink-500">{i.codigo}</span>
                        </td>
                        <td className="px-2 py-2 text-ink-700">{FACTOR_LABEL[i.factor]}</td>
                        <td className="num px-2 py-2 text-right font-semibold">{i.valorFormateado}</td>
                        <td className="px-4 py-2 text-right">
                          <Badge size="xs" className={SEMAFORO_BADGE[i.semaforo]}>
                            {SEMAFORO_LABEL[i.semaforo]}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                    {!usable && <tr className="border-t border-line"><td colSpan={4} className="px-4 py-4 text-center text-ink-700">Los indicadores no están disponibles hasta completar este cierre.</td></tr>}
                    {usable && !isReadOnlyTour && filasGuardadas === null && (
                      <tr className="border-t border-line">
                        <td colSpan={4} className="px-4 py-4 text-center text-ink-700">
                          {indicadoresError ? (
                            <span role="alert" className="inline-flex flex-wrap items-center justify-center gap-2">
                              No pudimos cargar los indicadores guardados.
                              <button type="button" onClick={() => setIndicadoresRetry((attempt) => attempt + 1)} className="font-semibold text-navy-600 underline">
                                Reintentar
                              </button>
                            </span>
                          ) : (
                            <span role="status">Cargando los resultados guardados de este cierre…</span>
                          )}
                        </td>
                      </tr>
                    )}
                    {usable && !isReadOnlyTour && filasGuardadas?.length === 0 && (
                      <tr className="border-t border-line"><td colSpan={4} className="px-4 py-4 text-center text-ink-700">Este cierre todavía no tiene resultados de indicadores guardados.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
          {tab === 'diagnostico' && (
            <Panel id={panelId('diagnostico')} labelledBy={tabId('diagnostico')}>
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                <section className="rounded-xl border border-line bg-card p-4">
                  <h3 className="text-[14px] font-semibold">Diagnóstico</h3>
                  <ul className="mt-2.5 flex flex-col gap-2">
                    {diagnostico.map((linea) => (
                      <li key={linea} className="text-[13.5px] leading-relaxed text-ink-700">{linea}</li>
                    ))}
                  </ul>
                  <p className="mt-3 border-t border-line pt-3 text-[13px] text-ink-700">
                    Pasivo + patrimonio:{' '}
                    <span className="num font-semibold text-ink-900">{usable ? formatUSD(pasivoTotal(registro) + patrimonio(registro)) : 'Sin dato'}</span>
                  </p>
                </section>
                <section className="rounded-xl border border-line bg-card p-4">
                  <h3 className="text-[14px] font-semibold">Historial de versiones</h3>
                  {historialCargando && otrasVersiones.length === 0 ? (
                    <p role="status" className="mt-2.5 text-[13px] text-ink-500">Cargando historial de versiones…</p>
                  ) : historialError && otrasVersiones.length === 0 ? (
                    <div role="alert" className="mt-2.5 flex flex-col items-start gap-2 text-[13px] text-destructive">
                      <span>No pudimos cargar el historial de este periodo.</span>
                      <button
                        type="button"
                        onClick={() => setHistorialRetry((attempt) => attempt + 1)}
                        className="font-semibold text-navy-600 underline"
                      >
                        Reintentar historial
                      </button>
                    </div>
                  ) : otrasVersiones.length === 0 ? (
                    <p className="mt-2.5 text-[13px] text-ink-500">No hay otras versiones para este periodo.</p>
                  ) : (
                    <ol className="mt-2.5 flex flex-col gap-2">
                      {otrasVersiones.map((v) => (
                        <li key={v.id} className="rounded-lg border border-line bg-surface p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-[13.5px]">v{v.version}</strong>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ESTADO_BADGE[v.estado]}`}>{v.estado}</span>
                            <button
                              type="button"
                              onClick={() => navigate(`/app/financiero/${v.id}`)}
                              className="ml-auto text-[13px] font-semibold text-navy-600 hover:underline"
                            >
                              Ver
                            </button>
                          </div>
                          {v.reemplazadoEn && (
                            <p className="mt-1.5 text-[12.5px] text-ink-700">
                              {v.sustituidoPorVersion
                                ? `Sustituida por v${v.sustituidoPorVersion}`
                                : 'Sustituida'} el {fechaSustitucion(v.reemplazadoEn)}.
                            </p>
                          )}
                          {v.observaciones && (
                            <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-700">{v.observaciones}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </section>
  )
}
