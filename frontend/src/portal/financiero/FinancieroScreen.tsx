import { useEffect, useMemo, useState } from 'react'
import { getMyFinancialRecords } from '@/api/public'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CircleCheck, Eye, GitCompareArrows, Landmark, Lock, Percent, Plus, Search, TrendingDown, TrendingUp, TriangleAlert, Wallet } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import type { RegistroFinanciero } from '@/portal/types'
import { activoCorriente, balanceCuadrado, gastosTotales, pasivoCorriente, utilidadNeta } from './calculo'
import { EvolucionFinancieraChart } from './EvolucionFinancieraChart'
import { formatPeriodo, formatUSD } from './formato'
import { Badge } from '@/portal/components/Badge'
import { Pagination } from '@/portal/components/Pagination'
import { registroDesdeBorrador } from './wizard-steps'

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

function variacion(actual: number, anterior: number | undefined): number | null {
  if (anterior === undefined || anterior === 0 || !Number.isFinite(anterior)) return null
  return ((actual - anterior) / Math.abs(anterior)) * 100
}

function Variacion({ valor }: { valor: number | null }) {
  if (valor === null) return <span className="text-[12.5px] text-ink-500">Sin periodo anterior</span>
  const sube = valor >= 0
  const Icono = sube ? TrendingUp : TrendingDown
  return (
    <span
      className={`inline-flex items-center gap-1 self-start rounded-full px-2 py-0.5 text-[12px] font-semibold ${
        sube ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand' : 'bg-destructive/12 text-destructive'
      }`}
    >
      <Icono className="size-3" aria-hidden="true" />
      {`${sube ? '+' : ''}${valor.toFixed(1)}% vs. mes anterior`}
    </span>
  )
}

export function FinancieroScreen() {
  const navigate = useNavigate()
  const {
    empresaActiva,
    registrosFinancieros,
    companyContextLoading,
    companyContextUnavailable,
  } = usePortalData()
  const [registrosApi, setRegistrosApi] = useState<RegistroFinanciero[]>([])
  const [empresaBorradoresApi, setEmpresaBorradoresApi] = useState<string | null>(null)
  const [errorEmpresaBorradores, setErrorEmpresaBorradores] = useState<string | null>(null)
  const [errorRevisionBorradores, setErrorRevisionBorradores] = useState(-1)
  const [reintentoBorradores, setReintentoBorradores] = useState(0)
  const [filtroEstado, setFiltroEstado] = useState<'todos' | RegistroFinanciero['estado']>('todos')
  const [busqueda, setBusqueda] = useState('')

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getMyFinancialRecords()
      .then((rows) => {
        if (!cancelled) {
          setRegistrosApi(rows.map(registroDesdeBorrador))
          setEmpresaBorradoresApi(empresaActiva.id)
          setErrorEmpresaBorradores(null)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorEmpresaBorradores(empresaActiva.id)
          setErrorRevisionBorradores(reintentoBorradores)
        }
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, reintentoBorradores, companyContextLoading, companyContextUnavailable])

  const registrosLocales = registrosFinancieros[empresaActiva.id] ?? []
  const registros = useMemo(() => {
    const persisted = empresaBorradoresApi === empresaActiva.id ? registrosApi : []
    const periodosPersistidos = new Set(persisted.map((registro) => registro.periodo))
    return [
      ...persisted,
      ...registrosLocales.filter((registro) => !periodosPersistidos.has(registro.periodo)),
    ]
  }, [empresaActiva.id, empresaBorradoresApi, registrosApi, registrosLocales])
  const errorBorradores =
    errorEmpresaBorradores === empresaActiva.id && errorRevisionBorradores === reintentoBorradores
  const elegiblesComparar = registros.filter((r) => r.estado === 'VIGENTE' || r.estado === 'REEMPLAZADO')
  const ultimoVigente = [...registros]
    .filter((r) => r.estado === 'VIGENTE')
    .sort((a, b) => b.periodo.localeCompare(a.periodo))[0]

  const filtrados = useMemo(() => {
    return [...registros]
      .filter((r) => (filtroEstado === 'todos' ? true : r.estado === filtroEstado))
      .filter((r) => formatPeriodo(r.periodo).toLowerCase().includes(busqueda.toLowerCase()))
      .sort((a, b) => b.periodo.localeCompare(a.periodo) || b.version - a.version)
  }, [registros, filtroEstado, busqueda])

  const [pagina, setPagina] = useState(1)
  const porPagina = 8
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / porPagina))
  const paginaActual = Math.min(pagina, totalPaginas)
  const filtradosPagina = filtrados.slice((paginaActual - 1) * porPagina, paginaActual * porPagina)

  useEffect(() => {
    setPagina(1)
  }, [filtroEstado, busqueda])

  const borradores = [...registros]
    .filter((r) => r.estado === 'BORRADOR')
    .sort((a, b) => b.periodo.localeCompare(a.periodo))
  const descuadrados = registros.filter((r) => r.estado === 'VIGENTE' && !balanceCuadrado(r))
  const vigentesOrdenados = [...registros]
    .filter((r) => r.estado === 'VIGENTE')
    .sort((a, b) => b.periodo.localeCompare(a.periodo))
  const anterior = vigentesOrdenados[1]
  const kpis = ultimoVigente
    ? [
        {
          icono: TrendingUp,
          titulo: 'Ingresos',
          valor: formatUSD(ultimoVigente.ingresosOperacionales),
          cambio: variacion(ultimoVigente.ingresosOperacionales, anterior?.ingresosOperacionales),
        },
        {
          icono: Wallet,
          titulo: 'Utilidad neta',
          valor: formatUSD(utilidadNeta(ultimoVigente)),
          cambio: variacion(utilidadNeta(ultimoVigente), anterior ? utilidadNeta(anterior) : undefined),
        },
        {
          icono: Percent,
          titulo: 'Margen neto',
          valor: ultimoVigente.ingresosOperacionales > 0
            ? `${((utilidadNeta(ultimoVigente) / ultimoVigente.ingresosOperacionales) * 100).toFixed(1)}%`
            : '—',
          cambio: undefined,
          nota: 'Utilidad neta sobre ingresos',
        },
        {
          icono: Landmark,
          titulo: 'Capital de trabajo',
          valor: formatUSD(activoCorriente(ultimoVigente) - pasivoCorriente(ultimoVigente)),
          cambio: undefined,
          nota: 'Activo corriente menos pasivo corriente',
        },
      ]
    : []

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
              Finalízala para que cuente en tus indicadores y en el dashboard.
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

      {ultimoVigente && (
        <div>
          <p className="mb-2.5 text-[13px] font-semibold text-ink-500">
            Último periodo vigente · {formatPeriodo(ultimoVigente.periodo)}
          </p>
          <ul className="stagger-children grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map(({ icono: Icono, titulo, valor, cambio, nota }) => (
              <li key={titulo} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
                <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-700">
                  <span className="grid size-7 place-items-center rounded-lg bg-navy-100 text-navy-700" aria-hidden="true">
                    <Icono className="size-4" />
                  </span>
                  {titulo}
                </span>
                <span className="num font-display text-[26px] font-bold leading-tight text-ink-900">{valor}</span>
                {cambio !== undefined ? <Variacion valor={cambio} /> : <span className="text-[12.5px] text-ink-500">{nota}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <section aria-label="Periodos financieros" className="overflow-hidden rounded-2xl border border-line bg-card">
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
              onChange={(e) => setBusqueda(e.target.value)}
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
                  onClick={() => setFiltroEstado(f.value)}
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
                    <Badge className={ESTADO_BADGE[r.estado]}>
                      {r.estado}
                    </Badge>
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

      <EvolucionFinancieraChart registros={registros} />
    </section>
  )
}
