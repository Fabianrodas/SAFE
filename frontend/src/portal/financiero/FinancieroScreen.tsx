import { useEffect, useMemo, useState } from 'react'
import { getMyFinancialRecords } from '@/api/public'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CircleCheck, Eye, GitCompareArrows, Landmark, Lock, Plus, Search, TrendingUp, TriangleAlert, Upload, Wallet } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import type { RegistroFinanciero } from '@/portal/types'
import { balanceCuadrado, gastosTotales, utilidadNeta } from './calculo'
import { formatPeriodo, formatUSD, periodoEsElegible } from './formato'
import { Badge } from '@/portal/components/Badge'
import { Pagination } from '@/portal/components/Pagination'
import { DesempenoFinanciero, KpiTile, RangeTabs, WaterfallChart, formatMesLargo } from '@/portal/viz'
import { registroDesdeBorrador } from './wizard-steps'
import { capitalTrabajo, pasosCascada, registroDeVentana, vigentesOrdenados, vigentesPorPeriodo } from './viz-model'
import { BarraVista } from '@/portal/vista/BarraVista'
import { montoDe, notaDe, textoRango, type Vista } from '@/portal/vista/periodos'
import { useVista } from '@/portal/vista/useVista'
import { useVistaFinanciera } from '@/portal/vista/useVistaFinanciera'
import { AYUDA_FINANCIERO_VISTAS } from './ayudas-vistas'

type Rango = '6' | '12' | 'todo'
const RANGOS: { id: Rango; etiqueta: string }[] = [
  { id: '6', etiqueta: '6 meses' },
  { id: '12', etiqueta: '12 meses' },
  { id: 'todo', etiqueta: 'Todo' },
]

const ESTADO_BADGE: Record<RegistroFinanciero['estado'], string> = {
  BORRADOR: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  VIGENTE: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  REEMPLAZADO: 'bg-surface text-ink-700',
}

const FILTROS_ESTADO: { value: 'todos' | RegistroFinanciero['estado']; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'VIGENTE', label: 'Vigentes' },
  { value: 'BORRADOR', label: 'Borradores' },
  { value: 'REEMPLAZADO', label: 'Reemplazados' },
]

const ESTADO_REGISTRO: Record<string, string> = { BORRADOR: 'Borrador', VIGENTE: 'Vigente', REEMPLAZADO: 'Reemplazado' }

export function FinancieroScreen() {
  const navigate = useNavigate()
  const {
    empresaActiva,
    registrosFinancieros,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
  } = usePortalData()
  const [carga, setCarga] = useState<{
    clave: string
    registros: RegistroFinanciero[] | null
  } | null>(null)
  const [reintentoBorradores, setReintentoBorradores] = useState(0)
  const [filtroEstado, setFiltroEstado] = useState<'todos' | RegistroFinanciero['estado']>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [rango, setRango] = useState<Rango>('12')

  const claveCarga = `${empresaActiva.id}:${reintentoBorradores}`
  const resultado = !isReadOnlyTour && carga?.clave === claveCarga ? carga : null

  useEffect(() => {
    if (isReadOnlyTour || companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getMyFinancialRecords()
      .then((rows) => {
        if (!cancelled) setCarga({ clave: claveCarga, registros: rows.map(registroDesdeBorrador) })
      })
      .catch(() => {
        if (!cancelled) setCarga({ clave: claveCarga, registros: null })
      })
    return () => { cancelled = true }
  }, [claveCarga, companyContextLoading, companyContextUnavailable, isReadOnlyTour])

  const registrosLocales = useMemo(
    () => registrosFinancieros[empresaActiva.id] ?? [],
    [empresaActiva.id, registrosFinancieros],
  )
  const registros = useMemo(() => {
    const persistidos = resultado?.registros ?? []
    const periodosPersistidos = new Set(persistidos.map((registro) => registro.periodo))
    return [
      ...persistidos,
      ...registrosLocales.filter((registro) => !periodosPersistidos.has(registro.periodo)),
    ]
  }, [resultado, registrosLocales])
  const errorBorradores = resultado?.registros === null
  const elegiblesComparar = vigentesPorPeriodo(registros)
  const vigentes = vigentesOrdenados(registros)
  const ultimoVigente = vigentes[vigentes.length - 1]
  const [vistaElegida, setVista] = useVista()
  // El Tour solo tiene cierres sueltos de ejemplo: muestra el mes, sin comparación.
  const vista: Vista = isReadOnlyTour ? 'MES' : vistaElegida
  const consultaVista = useVistaFinanciera(
    !isReadOnlyTour && Boolean(resultado?.registros), empresaActiva.id, vista, ultimoVigente?.periodo,
  )
  const datosVista = consultaVista.datos
  const mensual = vista === 'MES'
  const cargandoVista = !mensual && consultaVista.cargando
  const ingresosVista = montoDe(datosVista, 'INGRESOS')
  const utilidadVista = montoDe(datosVista, 'UTILIDAD_NETA')
  const registroCascada = mensual ? ultimoVigente : datosVista?.actual.disponible ? registroDeVentana(datosVista.actual) : undefined
  const etiquetaPeriodo = !ultimoVigente
    ? 'Sin periodos vigentes'
    : !mensual && datosVista ? textoRango(datosVista.actual.desde, datosVista.actual.hasta) : formatMesLargo(ultimoVigente.periodo)
  const ingresosPorPeriodo = new Map(vigentes.map((r) => [r.periodo, r.ingresosOperacionales]))
  const ingresosAnioAnterior = (periodo: string) =>
    ingresosPorPeriodo.get(`${Number(periodo.slice(0, 4)) - 1}${periodo.slice(4)}`) ?? null
  const ultimos12 = vigentes.slice(-12)
  const enRango = rango === 'todo' ? vigentes : vigentes.slice(-Number(rango))
  const cargandoRegistros = !isReadOnlyTour && resultado === null && registrosLocales.length === 0

  const filtrados = useMemo(() => {
    return [...registros]
      .filter((r) => (filtroEstado === 'todos' ? true : r.estado === filtroEstado))
      .filter((r) => formatPeriodo(r.periodo).toLowerCase().includes(busqueda.toLowerCase()))
      .sort((a, b) => b.periodo.localeCompare(a.periodo) || b.version - a.version)
  }, [registros, filtroEstado, busqueda])

  const [pagina, setPagina] = useState(1)
  const porPagina = 5
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / porPagina))
  const paginaActual = Math.min(pagina, totalPaginas)
  const filtradosPagina = filtrados.slice((paginaActual - 1) * porPagina, paginaActual * porPagina)

  const borradores = [...registros]
    .filter((r) => r.estado === 'BORRADOR')
    .sort((a, b) => b.periodo.localeCompare(a.periodo))
  const descuadrados = registros.filter(
    (r) => r.estado === 'VIGENTE' && r.cierreCompleto !== false && periodoEsElegible(r.periodo, r.periodoCerrado) && !balanceCuadrado(r),
  )

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Estados financieros</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            Carga tus periodos mensuales, corrige versiones y compara la evolución del negocio.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={elegiblesComparar.length < 2}
            onClick={() => navigate('/app/financiero/comparar')}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700 transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
          >
            {elegiblesComparar.length < 2
              ? <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              : <GitCompareArrows className="h-4 w-4" aria-hidden="true" />}
            Comparar periodos
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/financiero/subir')}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Subir archivo
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/financiero/nuevo')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white transition-colors hover:bg-navy-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva carga financiera
          </button>
        </div>
      </div>

      {errorBorradores && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card p-3.5">
          <span className="text-sm text-destructive">No pudimos cargar los periodos financieros.</span>
          <button
            type="button"
            className="min-h-10 rounded-md border border-line px-3 text-sm font-semibold text-navy-700"
            onClick={() => setReintentoBorradores((attempt) => attempt + 1)}
          >
            Reintentar
          </button>
        </div>
      )}

      {borradores.length > 0 && (
        <section
          aria-label="Cargas en borrador"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-brand/40 bg-amber-brand/10 px-4 py-3.5"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-brand/20 text-amber-deep dark:text-amber-brand" aria-hidden="true">
            <TriangleAlert className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1 basis-[min(100%,14rem)]">
            <p className="text-[14px] font-semibold text-ink-900">
              {borradores.length === 1
                ? `${formatPeriodo(borradores[0]!.periodo)} está en borrador`
                : `Tienes ${borradores.length} cargas en borrador sin finalizar`}
            </p>
            <p className="text-[13px] text-ink-700">
              {periodoEsElegible(borradores[0]!.periodo, borradores[0]!.periodoCerrado)
                ? 'Finalízala para que cuente en tus indicadores y en el dashboard.'
                : 'El mes sigue abierto en Ecuador. Puedes guardar los datos y confirmarlos desde el primer día del mes siguiente.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/app/financiero/${borradores[0]!.id}/editar`)}
            className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-navy-600 px-3.5 text-[13px] font-semibold text-white hover:bg-navy-700 sm:w-auto"
          >
            Retomar borrador
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>
      )}

      {descuadrados.length > 0 && (
        <section
          aria-label="Balances descuadrados"
          className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3.5"
        >
          <TriangleAlert className="mt-0.5 size-4.5 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-[13.5px] text-ink-900">
            <span className="font-semibold">Balance descuadrado en: </span>
            {descuadrados.map((r) => formatPeriodo(r.periodo)).join(', ')}. Revisa activos, pasivos y patrimonio.
          </p>
        </section>
      )}

      {!isReadOnlyTour && ultimoVigente && (
        <BarraVista vista={vista} onCambio={setVista} nota={datosVista && notaDe(datosVista)} error={consultaVista.error} onReintentar={consultaVista.reintentar} />
      )}

      <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <li>
          <KpiTile
            titulo={mensual ? 'Ingresos del último periodo' : `Ingresos ${vista}`}
            ayudaTema="Ingresos del último periodo"
            ayudaTexto={AYUDA_FINANCIERO_VISTAS.ingresos}
            icon={TrendingUp}
            valor={mensual ? ultimoVigente?.ingresosOperacionales ?? null : ingresosVista.valor}
            unidad="MONEDA"
            subtitulo={etiquetaPeriodo}
            delta={ingresosVista.delta}
            serie={ultimos12.map((r) => r.ingresosOperacionales)}
            cargando={cargandoRegistros || cargandoVista}
          />
        </li>
        <li>
          <KpiTile
            titulo={mensual ? 'Utilidad neta del último periodo' : `Utilidad neta ${vista}`}
            ayudaTema="Utilidad neta del último periodo"
            ayudaTexto={AYUDA_FINANCIERO_VISTAS.utilidad}
            icon={Wallet}
            valor={mensual ? (ultimoVigente ? utilidadNeta(ultimoVigente) : null) : utilidadVista.valor}
            unidad="MONEDA"
            subtitulo={etiquetaPeriodo}
            delta={utilidadVista.delta}
            serie={ultimos12.map(utilidadNeta)}
            cargando={cargandoRegistros || cargandoVista}
          />
        </li>
        <li>
          <KpiTile
            titulo="Capital de trabajo"
            ayudaTema="Capital de trabajo"
            ayudaTexto={AYUDA_FINANCIERO_VISTAS.capitalTrabajo}
            icon={Landmark}
            valor={ultimoVigente ? capitalTrabajo(ultimoVigente) : null}
            unidad="MONEDA"
            subtitulo="Activo corriente menos pasivo corriente"
            delta={montoDe(datosVista, 'CAPITAL_TRABAJO').delta}
            serie={ultimos12.map(capitalTrabajo)}
            cargando={cargandoRegistros}
          />
        </li>
      </ul>

      <section aria-labelledby="periodos-titulo" className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4">
          <h2 id="periodos-titulo" className="text-[16px] font-semibold text-ink-900">Periodos cargados</h2>
          <span className="text-[13px] text-ink-500">{registros.length} {registros.length === 1 ? 'periodo' : 'periodos'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3.5">
          <div className="relative min-w-[12rem] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500"
            />
            <label htmlFor="financiero-buscar" className="sr-only">
              Buscar periodo
            </label>
            <input
              id="financiero-buscar"
              type="search"
              value={busqueda}
              onChange={(e) => { setBusqueda(e.target.value); setPagina(1) }}
              placeholder="Buscar periodo…"
              className="min-h-10 w-full rounded-lg border border-line bg-card py-2 pl-9 pr-2.5 text-[13.5px] focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/25"
            />
          </div>
          <div role="group" aria-label="Estado" className="flex flex-wrap gap-1.5">
            {FILTROS_ESTADO.map((f) => {
              const activo = filtroEstado === f.value
              return (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => { setFiltroEstado(f.value); setPagina(1) }}
                  className={`min-h-9 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
                    activo ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:border-ink-500'
                  }`}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-ink-500">
                <th scope="col" className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Periodo</th>
                <th scope="col" className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Estado</th>
                <th scope="col" className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide">Ingresos</th>
                <th scope="col" className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide">Gastos</th>
                <th scope="col" className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide">Utilidad</th>
                <th scope="col" className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Balance</th>
                <th scope="col" className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtradosPagina.map((r) => (
                <tr key={r.id} className="border-t border-line transition-colors hover:bg-surface/60">
                  <td className="px-3.5 py-3 whitespace-nowrap">
                    <span className="font-semibold text-ink-900">{formatPeriodo(r.periodo)}</span>
                    <span className="num ml-2 rounded bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink-500">v{r.version}</span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge className={ESTADO_BADGE[r.estado]}>
                        {ESTADO_REGISTRO[r.estado]}
                      </Badge>
                      {!periodoEsElegible(r.periodo, r.periodoCerrado) && <Badge className="bg-amber-brand/15 text-amber-deep dark:text-amber-brand">Periodo abierto</Badge>}
                      {r.estado !== 'BORRADOR' && r.cierreCompleto === false && <Badge className="bg-amber-brand/15 text-amber-deep dark:text-amber-brand">Datos incompletos</Badge>}
                      {r.sinActividad && <Badge className="bg-navy-100 text-navy-700 dark:bg-navy-600/30 dark:text-white">Sin actividad</Badge>}
                    </div>
                  </td>
                  <td className="num px-3.5 py-2.5 text-right">{formatUSD(r.ingresosOperacionales)}</td>
                  <td className="num px-3.5 py-2.5 text-right">{formatUSD(gastosTotales(r))}</td>
                  <td className={`num px-3.5 py-2.5 text-right font-semibold ${utilidadNeta(r) < 0 ? 'text-destructive' : 'text-ink-900'}`}>{formatUSD(utilidadNeta(r))}</td>
                  <td className="px-3.5 py-2.5 text-[12.5px] font-semibold">
                    {balanceCuadrado(r) ? (
                      <span className="inline-flex items-center gap-1 text-emerald-deep dark:text-emerald-brand">
                        <CircleCheck className="size-3.5" aria-hidden="true" />
                        Cuadrado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-destructive">
                        <TriangleAlert className="size-3.5" aria-hidden="true" />
                        Descuadrado
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex flex-nowrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/app/financiero/${r.id}`)}
                        aria-label={`Ver periodo ${formatPeriodo(r.periodo)}`}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[12.5px] font-semibold text-ink-700 transition-colors hover:border-ink-500"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        Ver
                      </button>
                      {r.estado === 'BORRADOR' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/financiero/${r.id}/editar`)}
                          aria-label={`Continuar carga del periodo ${formatPeriodo(r.periodo)}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-navy-600 px-2.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-navy-700"
                        >
                          Continuar
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtradosPagina.length === 0 && !errorBorradores && (
            <p className="px-4.5 py-8 text-center text-[13.5px] text-ink-500">
              {registros.length === 0
                ? 'Aún no hay periodos cargados para esta empresa.'
                : 'Ningún periodo coincide con los filtros.'}
            </p>
          )}
          {filtrados.length > 0 && (
            <div className="border-t border-line/70 p-3.5">
              <Pagination
                paginaActual={paginaActual}
                totalPaginas={totalPaginas}
                onChange={setPagina}
                ariaLabel="Páginas de periodos financieros"
              />
            </div>
          )}
        </div>
      </section>

      <DesempenoFinanciero
        titulo="Evolución financiera"
        ayudaTema="Evolución financiera"
        ayudaTexto={AYUDA_FINANCIERO_VISTAS.evolucion}
        descripcion={`${enRango.length} periodos vigentes`}
        serie={{
          periodos: enRango.map((r) => r.periodo),
          ingresos: enRango.map((r) => r.ingresosOperacionales),
          gastos: enRango.map(gastosTotales),
          utilidad: enRango.map(utilidadNeta),
          ingresosAnioAnterior: enRango.map((r) => ingresosAnioAnterior(r.periodo)),
        }}
        cargando={cargandoRegistros}
        acciones={<RangeTabs etiqueta="Rango de periodos" opciones={RANGOS} valor={rango} onCambio={setRango} />}
      />

      <WaterfallChart
        titulo={ultimoVigente ? `De los ingresos a la utilidad · ${etiquetaPeriodo}` : 'De los ingresos a la utilidad'}
        ayudaTema="De los ingresos a la utilidad"
        ayudaTexto={AYUDA_FINANCIERO_VISTAS.cascada}
        pasos={registroCascada ? pasosCascada(registroCascada) : []}
        unidad="MONEDA"
      />


    </section>
  )
}
