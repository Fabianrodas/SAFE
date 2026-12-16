import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Landmark, TrendingUp, UserPlus } from 'lucide-react'
import { ApiRequestError, getMyFinancialRecords } from '@/api/public'
import {
  getCompanySimulations,
  getSimulationScenario,
  getSimulationScenarios,
  runCompanySimulation,
  type CompanySimulation,
  type CompanySimulationPage,
  type SimulationScenarioDetail,
  type SimulationScenarioSummary,
} from '@/api/simulations'
import { usePortalData } from '@/portal/PortalDataContext'
import { Card } from '@/portal/components/Card'
import { registroDesdeBorrador } from '@/portal/financiero/wizard-steps'
import { formatUSD } from '@/portal/financiero/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { formatMesLargo } from '@/portal/viz/format'
import type { RegistroFinanciero } from '@/portal/types'
import { ResultadosSimulacion } from './ResultadosSimulacion'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SIMULADOR } from './ayudas-campos'
import { opcionesDe } from './opciones'
import { ultimoRegistroVigente, valoresIniciales } from './sugerencias'

const ESCENARIO_ICON: Record<string, typeof TrendingUp> = {
  CONTRATACION_PERSONAL: UserPlus,
  AUMENTO_VENTAS: TrendingUp,
  CAMBIO_REGIMEN_TRIBUTARIO: Landmark,
  AUMENTO_CAPITAL: Building2,
}

type Paso = 1 | 2 | 3
type Catalogo =
  | { estado: 'cargando' }
  | { estado: 'listo'; escenarios: SimulationScenarioSummary[] }
  | { estado: 'sin-modulo' }
  | { estado: 'error'; mensaje: string }

function mensajeDe(error: unknown, alternativo: string): string {
  return error instanceof Error && error.message ? error.message : alternativo
}

/** Valida contra los rangos del escenario; devuelve números o los errores por campo. */
function validar(
  escenario: SimulationScenarioDetail,
  valores: Record<string, string>,
): { entradas: Record<string, number> } | { errores: Record<string, string> } {
  const entradas: Record<string, number> = {}
  const errores: Record<string, string> = {}
  for (const variable of escenario.variables) {
    const texto = (valores[variable.codigo] ?? '').trim()
    const numero = Number(texto)
    const minimo = variable.valor_minimo === null ? null : Number(variable.valor_minimo)
    const maximo = variable.valor_maximo === null ? null : Number(variable.valor_maximo)
    if (texto === '' && !variable.obligatoria) continue
    if (texto === '' || !Number.isFinite(numero)) {
      errores[variable.codigo] = 'Ingresa un número.'
    } else if ((minimo !== null && numero < minimo) || (maximo !== null && numero > maximo)) {
      errores[variable.codigo] =
        minimo !== null && maximo !== null
          ? `Debe estar entre ${minimo} y ${maximo}.`
          : minimo !== null
            ? `Debe ser al menos ${minimo}.`
            : `Debe ser como máximo ${maximo}.`
    } else {
      entradas[variable.codigo] = numero
    }
  }
  return Object.keys(errores).length ? { errores } : { entradas }
}

export function SimuladorScreen() {
  const context = usePortalData()
  return <SimuladorEmpresa key={context.empresaActiva.id} context={context} />
}

function SimuladorEmpresa({ context }: { context: ReturnType<typeof usePortalData> }) {
  const navigate = useNavigate()
  const { empresaActiva, isReadOnlyTour, companyContextLoading, companyContextUnavailable, tourData } = context
  const habilitado = !isReadOnlyTour && !companyContextLoading && !companyContextUnavailable

  const [step, setStep] = useState<Paso>(1)
  const [catalogoReal, setCatalogo] = useState<Catalogo>({ estado: 'cargando' })
  const [catalogoIntento, setCatalogoIntento] = useState(0)
  const [escenario, setEscenario] = useState<SimulationScenarioDetail | null>(null)
  const [cargandoEscenario, setCargandoEscenario] = useState(false)
  const [valores, setValores] = useState<Record<string, string>>({})
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({})
  const [errorAccion, setErrorAccion] = useState('')
  const [ejecutando, setEjecutando] = useState(false)
  const [resultado, setResultado] = useState<CompanySimulation | null>(null)
  const [registroBaseIntento, setRegistroBaseIntento] = useState(0)
  const [baseCargada, setBaseCargada] = useState<{
    intento: number
    registro?: RegistroFinanciero
    error?: string
  } | null>(null)
  const [baseUsadaId, setBaseUsadaId] = useState<string | undefined>(undefined)
  const [paginaHistorial, setPaginaHistorial] = useState(1)
  const [historialIntento, setHistorialIntento] = useState(0)
  const [historialCargado, setHistorialCargado] = useState<{
    clave: string
    datos?: CompanySimulationPage
    error?: string
  } | null>(null)

  const catalogo: Catalogo = tourData
    ? { estado: 'listo', escenarios: tourData.ESCENARIOS_SIMULADOR_TOUR }
    : catalogoReal
  const historialClave = `${paginaHistorial}:${historialIntento}`
  const historialActual = historialCargado?.clave === historialClave ? historialCargado : null
  const historial = historialActual?.datos ?? null
  const errorHistorial = historialActual?.error ?? ''
  const baseActual = baseCargada?.intento === registroBaseIntento ? baseCargada : null
  const registroBase = baseActual?.registro
  const registroBaseCargando = baseActual === null
  const registroBaseError = baseActual?.error ?? ''

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    getSimulationScenarios()
      .then((escenarios) => { if (vigente) setCatalogo({ estado: 'listo', escenarios }) })
      .catch((error: unknown) => {
        if (!vigente) return
        setCatalogo(
          error instanceof ApiRequestError && error.code === 'SIMULATION_MODULE_FORBIDDEN'
            ? { estado: 'sin-modulo' }
            : { estado: 'error', mensaje: mensajeDe(error, 'No pudimos cargar los escenarios.') },
        )
      })
    return () => { vigente = false }
  }, [habilitado, catalogoIntento])

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    getCompanySimulations(empresaActiva.id, paginaHistorial, 10)
      .then((datos) => {
        if (vigente) setHistorialCargado({ clave: historialClave, datos })
      })
      .catch((error: unknown) => {
        if (!vigente) return
        setHistorialCargado({
          clave: historialClave,
          error: mensajeDe(error, 'No pudimos cargar el historial.'),
        })
      })
    return () => { vigente = false }
  }, [habilitado, empresaActiva.id, historialClave, paginaHistorial])

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    getMyFinancialRecords()
      .then((registros) => {
        if (vigente) {
          const registro = ultimoRegistroVigente(registros.map(registroDesdeBorrador))
          setBaseCargada({ intento: registroBaseIntento, registro })
        }
      })
      .catch(() => {
        if (vigente) {
          setBaseCargada({
            intento: registroBaseIntento,
            error: 'No pudimos revisar tus cierres financieros. Inténtalo de nuevo para usar el simulador con una base confiable.',
          })
        }
      })
    return () => { vigente = false }
  }, [habilitado, empresaActiva.id, registroBaseIntento])

  const seleccionar = async (resumen: SimulationScenarioSummary) => {
    if ((registroBaseCargando || registroBaseError) && !isReadOnlyTour) return
    setCargandoEscenario(true)
    setErrorAccion('')
    if (tourData && resumen.id === tourData.DETALLE_ESCENARIO_VENTAS_TOUR.id) {
      setEscenario(tourData.DETALLE_ESCENARIO_VENTAS_TOUR)
      setValores(tourData.VALORES_ESCENARIO_VENTAS_TOUR)
      setErroresCampo({})
      setResultado(null)
      setStep(2)
      setCargandoEscenario(false)
      return
    }
    try {
      const detalle = await getSimulationScenario(resumen.id)
      setEscenario(detalle)
      setValores(valoresIniciales(detalle, registroBase, empresaActiva.fiscal?.obligadoContabilidad === 'Sí'))
      setBaseUsadaId(
        registroBase && detalle.variables.some((variable) => (
          variable.codigo === 'ingresosMensualesBase' || variable.codigo === 'pctCostoVariable'
        ))
          ? registroBase.id
          : undefined,
      )
      setErroresCampo({})
      setResultado(null)
      setStep(2)
    } catch (error) {
      setErrorAccion(mensajeDe(error, 'No pudimos abrir el escenario.'))
    } finally {
      setCargandoEscenario(false)
    }
  }

  const ejecutar = async () => {
    if (!escenario || ejecutando || isReadOnlyTour) return
    const validacion = validar(escenario, valores)
    if ('errores' in validacion) {
      setErroresCampo(validacion.errores)
      return
    }
    setErroresCampo({})
    setErrorAccion('')
    setEjecutando(true)
    try {
      const ejecutada = baseUsadaId
        ? await runCompanySimulation(empresaActiva.id, escenario.id, validacion.entradas, baseUsadaId)
        : await runCompanySimulation(empresaActiva.id, escenario.id, validacion.entradas)
      setResultado(ejecutada)
      setStep(3)
      setPaginaHistorial(1)
      setHistorialIntento((intento) => intento + 1)
    } catch (error) {
      setErrorAccion(
        error instanceof ApiRequestError && error.code === 'PLAN_LIMIT_REACHED'
          ? 'Alcanzaste el límite de simulaciones de tu plan este mes.'
          : mensajeDe(error, 'No pudimos ejecutar la simulación.'),
      )
    } finally {
      setEjecutando(false)
    }
  }

  const nuevaSimulacion = () => {
    setEscenario(null)
    setResultado(null)
    setErrorAccion('')
    setBaseUsadaId(undefined)
    setStep(1)
  }

  const pasos: { n: Paso; label: string }[] = [
    { n: 1, label: 'Escenario' },
    { n: 2, label: 'Variables' },
    { n: 3, label: 'Resultado' },
  ]
  const pasoDisponible = (n: Paso) => n === 1 || (n === 2 && escenario !== null) || (n === 3 && resultado !== null)

  return (
    <section className="flex flex-col gap-4.5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Simulador</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            Evalúa escenarios financieros y tributarios antes de tomar decisiones importantes para tu empresa.
          </p>
        </div>
        {step === 3 && (
          <button
            type="button"
            onClick={nuevaSimulacion}
            className="min-h-11 rounded-lg border border-line bg-card px-4 text-[13.5px] font-semibold text-navy-700"
          >
            Nueva simulación
          </button>
        )}
      </div>

      {isReadOnlyTour && (
        <Card as="section" padding="lg">
          <p className="text-sm text-ink-700">
            Los datos de este escenario son ficticios y solo sirven para mostrarte el simulador. En el modo Tour no se pueden cambiar ni guardar.
          </p>
        </Card>
      )}
      {(
        <>
          <ol className="flex flex-wrap gap-5">
            {pasos.map((p) => (
              <li key={p.n} className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => pasoDisponible(p.n) && setStep(p.n)}
                  disabled={!pasoDisponible(p.n)}
                  aria-current={p.n === step}
                  className={`grid h-7.5 w-7.5 place-items-center rounded-full border text-[13px] font-bold disabled:cursor-not-allowed ${
                    p.n === step
                      ? 'border-navy-600 bg-navy-600 text-white'
                      : p.n < step
                        ? 'border-emerald-brand bg-emerald-soft text-emerald-deep'
                        : 'border-line bg-card text-ink-500'
                  }`}
                >
                  {p.n}
                </button>
                <span className={`text-[13px] ${p.n === step ? 'font-semibold text-ink-900' : 'text-ink-500'}`}>{p.label}</span>
              </li>
            ))}
          </ol>

          {errorAccion && step !== 2 && (
            <p role="alert" className="text-sm text-red-700">{errorAccion}</p>
          )}

          {step === 1 && (
            <Card as="section" className="p-5">
              <h2 className="text-lg font-semibold">1. Escenario</h2>
              <p className="mt-1.5 text-[13.5px] text-ink-700">Selecciona el tipo de escenario que deseas simular.</p>
              {registroBaseCargando && !isReadOnlyTour && (
                <p role="status" className="mt-3 text-sm text-ink-500">
                  Esperando el último cierre financiero para sugerir valores correctos…
                </p>
              )}
              {registroBaseError && !isReadOnlyTour && (
                <p role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-red-700">
                  <span>{registroBaseError}</span>
                  <button
                    type="button"
                    onClick={() => setRegistroBaseIntento((intento) => intento + 1)}
                    className="min-h-9 rounded-lg border border-line bg-card px-3 font-semibold text-navy-700"
                  >
                    Reintentar
                  </button>
                </p>
              )}
              {catalogo.estado === 'cargando' && (
                <p role="status" className="mt-4 text-sm text-ink-600">Cargando escenarios…</p>
              )}
              {catalogo.estado === 'sin-modulo' && (
                <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-ink-700">
                  <span>Tu plan no incluye el simulador.</span>
                  <button type="button" onClick={() => navigate('/app/plan')} className="min-h-10 rounded-lg border border-line bg-card px-3 font-semibold text-navy-700">
                    Ver planes
                  </button>
                </div>
              )}
              {catalogo.estado === 'error' && (
                <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-red-700">
                  <span>{catalogo.mensaje}</span>
                  <button
                    type="button"
                    onClick={() => { setCatalogo({ estado: 'cargando' }); setCatalogoIntento((n) => n + 1) }}
                    className="min-h-10 rounded-lg border border-line bg-card px-3 font-semibold text-navy-700"
                  >
                    Reintentar
                  </button>
                </div>
              )}
              {catalogo.estado === 'listo' && catalogo.escenarios.length === 0 && (
                <p className="mt-4 text-sm text-ink-700">
                  Todavía no hay escenarios publicados. El equipo SAFE los habilitará desde la administración.
                </p>
              )}
              {catalogo.estado === 'listo' && catalogo.escenarios.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {catalogo.escenarios.map((e) => {
                    const Icono = ESCENARIO_ICON[e.codigo] ?? TrendingUp
                    return (
                      <button
                        key={e.id}
                        type="button"
                        disabled={cargandoEscenario || (!isReadOnlyTour && (registroBaseCargando || Boolean(registroBaseError)))}
                        onClick={() => void seleccionar(e)}
                        className="flex flex-col items-center gap-3 card-lift rounded-xl border border-line bg-card p-5 text-center hover:border-navy-600 disabled:cursor-wait"
                      >
                        <span className="self-end text-[10.5px] font-bold uppercase tracking-wide text-ink-500">{e.categoria}</span>
                        <span className="grid h-14 w-14 place-items-center rounded-full bg-navy-100 text-navy-700">
                          <Icono className="h-7 w-7" aria-hidden="true" />
                        </span>
                        <h3 className="text-[16px] font-semibold">{e.nombre}</h3>
                        {e.descripcion && <p className="text-[13px] leading-relaxed text-ink-700">{e.descripcion}</p>}
                      </button>
                    )
                  })}
                </div>
              )}
            </Card>
          )}

          {step === 1 && (
            <Card as="section" padding="lg" aria-label="Historial de simulaciones">
              <h2 className="text-[16px] font-semibold">Historial de simulaciones</h2>
              <div className="mt-3 flex flex-col gap-2.5">
                {isReadOnlyTour ? (
                  <p className="py-6 text-center text-[13px] text-ink-500">El historial real aparece cuando registras tu empresa.</p>
                ) : errorHistorial ? (
                  <p role="alert" className="text-sm text-red-700">{errorHistorial}</p>
                ) : historial === null ? (
                  <p role="status" className="py-6 text-center text-[13px] text-ink-500">Cargando historial…</p>
                ) : historial.items.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-ink-500">Todavía no has ejecutado ninguna simulación.</p>
                ) : (
                  historial.items.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line/70 p-3">
                      <div className="min-w-0 flex-1 basis-[200px]">
                        <p className="text-[13.5px] font-semibold">{s.nombre_escenario}</p>
                        <p className="mt-0.5 text-[12px] text-ink-500">
                          {formatFecha(s.created_at.slice(0, 10))} · {empresaActiva.nombre}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/app/simulador/${s.id}`)}
                        className="min-h-9.5 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-navy-700"
                      >
                        Ver detalle
                      </button>
                    </div>
                  ))
                )}
              </div>
              {!isReadOnlyTour && historial && historial.total > historial.page_size && (
                <nav aria-label="Paginación del historial" className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
                  <button
                    type="button"
                    disabled={historial.page <= 1}
                    onClick={() => setPaginaHistorial((page) => Math.max(1, page - 1))}
                    className="min-h-9 rounded-lg border border-line bg-card px-3 text-xs font-semibold disabled:opacity-50"
                  >
                    Página anterior
                  </button>
                  <span className="text-xs text-ink-500">
                    Página {historial.page} de {Math.ceil(historial.total / historial.page_size)}
                  </span>
                  <button
                    type="button"
                    aria-label="Siguiente página del historial"
                    disabled={historial.page >= Math.ceil(historial.total / historial.page_size)}
                    onClick={() => setPaginaHistorial((page) => page + 1)}
                    className="min-h-9 rounded-lg border border-line bg-card px-3 text-xs font-semibold disabled:opacity-50"
                  >
                    Página siguiente
                  </button>
                </nav>
              )}
            </Card>
          )}

          {step === 2 && escenario && (
            <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-[1fr_280px] lg:items-start">
              <Card as="section" className="p-5">
                <h2 className="text-lg font-semibold">2. Variables</h2>
                <p className="mt-1.5 text-[13.5px] text-ink-700">Completa la información requerida para tu simulación.</p>
                {escenario.parametros_sistema.map((parametro) => (
                  <p key={parametro.codigo} role="note" className="mt-3 rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-xs text-ink-700">
                    {parametro.nombre}: {parametro.codigo === 'SBU_VIGENTE' ? formatUSD(Number(parametro.valor)) : `${parametro.valor}${parametro.unidad ?? ''}`}
                    {parametro.vigente_desde && ` · Vigente del ${parametro.vigente_desde}${parametro.vigente_hasta ? ` al ${parametro.vigente_hasta}` : ''}`}
                    {' · '}
                    <a href={parametro.fuente} target="_blank" rel="noreferrer" className="font-semibold underline">Ver fuente</a>
                  </p>
                ))}
                {escenario.codigo === 'CONTRATACION_PERSONAL' && !escenario.parametros_sistema.some((p) => p.codigo === 'SBU_VIGENTE') && (
                  <p role="alert" className="mt-3 text-sm text-red-700">
                    No hay un salario básico vigente y verificado. Este escenario no está disponible hasta que SAFE publique ese dato.
                  </p>
                )}
                {registroBaseCargando && !isReadOnlyTour ? (
                  <p role="status" className="mt-3 text-sm text-ink-500">Esperando el último cierre financiero antes de sugerir valores…</p>
                ) : baseUsadaId && registroBase ? (
                  <p role="status" className="mt-3 text-sm text-ink-500">
                    Los valores iniciales se basan en el cierre de {formatMesLargo(registroBase.periodo)} (versión {registroBase.version}). Puedes cambiarlos antes de ejecutar.
                  </p>
                ) : null}
                <div className="mt-4 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
                  {escenario.variables.map((v) => {
                    const opciones = opcionesDe(v.codigo)
                    return (
                    <div key={v.codigo} className="min-w-0">
                      <div className="mb-1.5 flex items-center gap-1.5">
                        <label htmlFor={`sim-${v.codigo}`} className="block text-[12.5px] font-semibold text-ink-700">
                          {v.nombre}
                        </label>
                        <AyudaInfo tema={v.nombre} texto={v.descripcion || AYUDA_SIMULADOR.variables[v.codigo] || AYUDA_SIMULADOR.variables.variableGenerica} />
                      </div>
                      <div className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-line bg-card px-3">
                        {opciones ? (
                          <select
                            id={`sim-${v.codigo}`}
                            value={valores[v.codigo] ?? ''}
                            disabled={isReadOnlyTour}
                            aria-invalid={Boolean(erroresCampo[v.codigo])}
                            onChange={(event) => setValores((actual) => ({ ...actual, [v.codigo]: event.target.value }))}
                            className="min-h-11 min-w-0 flex-1 bg-transparent text-[14px] text-ink-900 focus:outline-none"
                          >
                            {opciones.map((opcion) => <option key={opcion.valor} value={opcion.valor}>{opcion.etiqueta}</option>)}
                          </select>
                        ) : (
                        <input
                          id={`sim-${v.codigo}`}
                          type="number"
                          inputMode="decimal"
                          value={valores[v.codigo] ?? ''}
                          disabled={isReadOnlyTour}
                          min={v.valor_minimo ?? undefined}
                          max={v.valor_maximo ?? undefined}
                          aria-invalid={Boolean(erroresCampo[v.codigo])}
                          onChange={(event) => setValores((actual) => ({ ...actual, [v.codigo]: event.target.value }))}
                          className="min-w-0 flex-1 bg-transparent text-[14px] focus:outline-none"
                        />
                        )}
                        {!opciones && v.unidad && <span className="shrink-0 text-[12px] text-ink-500">{v.unidad}</span>}
                      </div>
                      {erroresCampo[v.codigo] && <p className="mt-1.5 text-[11.5px] text-red-700">{erroresCampo[v.codigo]}</p>}
                      {v.descripcion && <p className="mt-1.5 text-[11.5px] text-ink-500">{v.descripcion}</p>}
                    </div>
                    )
                  })}
                </div>
                {errorAccion && <p role="alert" className="mt-4 text-sm text-red-700">{errorAccion}</p>}
                <div className="mt-5 flex flex-wrap justify-end gap-2.5 border-t border-line/70 pt-4">
                  <button type="button" onClick={() => setStep(1)} className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700">
                    Atrás
                  </button>
                  <button
                    type="button"
                    onClick={() => void ejecutar()}
                    disabled={ejecutando || isReadOnlyTour || (escenario.codigo === 'CONTRATACION_PERSONAL' && !escenario.parametros_sistema.some((p) => p.codigo === 'SBU_VIGENTE'))}
                    className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {isReadOnlyTour ? 'Ejecución no disponible en modo Tour' : ejecutando ? 'Ejecutando…' : 'Ejecutar simulación'}
                  </button>
                </div>
              </Card>

              <aside className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4.5 lg:sticky lg:top-4.5">
                <span className="w-fit rounded-full bg-navy-100 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-navy-700">
                  {escenario.categoria}
                </span>
                <h3 className="text-[15px] font-semibold leading-tight">{escenario.nombre}</h3>
                {escenario.descripcion && <p className="text-[12.5px] leading-relaxed text-ink-700">{escenario.descripcion}</p>}
                <p className="text-[12px] text-ink-500">
                  Los resultados se calculan en SAFE con fórmulas revisadas y quedan guardados en tu historial.
                </p>
              </aside>
            </div>
          )}

          {step === 3 && resultado && (
            <ResultadosSimulacion simulacion={resultado} onVolver={() => setStep(2)} />
          )}
        </>
      )}
    </section>
  )
}
