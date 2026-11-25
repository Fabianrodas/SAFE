import { useEffect, useMemo, useState } from 'react'
import { getMyFinancialRecords } from '@/api/public'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, Landmark, Lock, Search, TrendingUp, TriangleAlert, Wallet } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import type { RegistroFinanciero } from '@/portal/types'
import { balanceCuadrado, gastosTotales, utilidadNeta } from './calculo'
import { formatPeriodo, formatUSD } from './formato'
import { AlertBox } from '@/portal/components/AlertBox'
import { Badge } from '@/portal/components/Badge'
import { Pagination } from '@/portal/components/Pagination'
import { DesempenoFinanciero, KpiTile, RangeTabs, WaterfallChart, formatMesLargo } from '@/portal/viz'
import { registroDesdeBorrador } from './wizard-steps'
import { capitalTrabajo, deltaContra, pasosCascada, vigentesOrdenados } from './viz-model'
import { AYUDA_FINANCIERO_VISTAS } from './ayudas-vistas'

type Rango = '6' | '12' | 'todo'
const RANGOS: { id: Rango; etiqueta: string }[] = [
  { id: '6', etiqueta: '6 meses' },
  { id: '12', etiqueta: '12 meses' },
  { id: 'todo', etiqueta: 'Todo' },
]

const ESTADO_BADGE: Record<RegistroFinanciero['estado'], string> = {
  BORRADOR: 'bg-amber-soft text-amber-deep',
  VIGENTE: 'bg-emerald-soft text-emerald-deep',
  REEMPLAZADO: 'bg-surface text-ink-700',
}

const ESTADO_REGISTRO: Record<string, string> = { BORRADOR: 'Borrador', VIGENTE: 'Vigente', REEMPLAZADO: 'Reemplazado' }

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
  const [rango, setRango] = useState<Rango>('12')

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
  const vigentes = vigentesOrdenados(registros)
  const ultimoVigente = vigentes[vigentes.length - 1]
  const anteriorVigente = vigentes[vigentes.length - 2]
  const ultimos12 = vigentes.slice(-12)
  const enRango = rango === 'todo' ? vigentes : vigentes.slice(-Number(rango))
  const cargandoRegistros = empresaBorradoresApi !== empresaActiva.id && !errorEmpresaBorradores && registrosLocales.length === 0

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

  useEffect(() => {
    setPagina(1)
  }, [filtroEstado, busqueda])

  const alertas: string[] = []
  const borradores = registros.filter((r) => r.estado === 'BORRADOR')
  if (borradores.length > 0) {
    alertas.push(`Tienes ${borradores.length} carga(s) en borrador sin finalizar.`)
  }
  registros
    .filter((r) => r.estado === 'VIGENTE' && !balanceCuadrado(r))
    .forEach((r) => alertas.push(`El periodo ${formatPeriodo(r.periodo)} tiene un balance descuadrado.`))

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
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700 disabled:opacity-50"
          >
            {elegiblesComparar.length < 2 && <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
            Comparar periodos
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/financiero/nuevo')}
            className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white"
          >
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

      {alertas.length > 0 && (
        <section aria-label="Alertas y validaciones" className="flex flex-col gap-2">
          {alertas.map((a) => (
            <AlertBox key={a} icon={TriangleAlert} tono="atencion">
              <p className="text-[13px] leading-relaxed text-ink-900">{a}</p>
            </AlertBox>
          ))}
        </section>
      )}

      <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <li>
          <KpiTile
            titulo="Ingresos del último periodo"
            ayudaTema="Ingresos del último periodo"
            ayudaTexto={AYUDA_FINANCIERO_VISTAS.ingresos}
            icon={TrendingUp}
            valor={ultimoVigente?.ingresosOperacionales ?? null}
            unidad="MONEDA"
            subtitulo={ultimoVigente ? formatMesLargo(ultimoVigente.periodo) : 'Sin periodos vigentes'}
            delta={ultimoVigente ? deltaContra(ultimoVigente.ingresosOperacionales, anteriorVigente?.ingresosOperacionales) : null}
            serie={ultimos12.map((r) => r.ingresosOperacionales)}
            cargando={cargandoRegistros}
          />
        </li>
        <li>
          <KpiTile
            titulo="Utilidad neta del último periodo"
            ayudaTema="Utilidad neta del último periodo"
            ayudaTexto={AYUDA_FINANCIERO_VISTAS.utilidad}
            icon={Wallet}
            valor={ultimoVigente ? utilidadNeta(ultimoVigente) : null}
            unidad="MONEDA"
            subtitulo={ultimoVigente ? formatMesLargo(ultimoVigente.periodo) : 'Sin periodos vigentes'}
            delta={ultimoVigente ? deltaContra(utilidadNeta(ultimoVigente), anteriorVigente && utilidadNeta(anteriorVigente)) : null}
            serie={ultimos12.map(utilidadNeta)}
            cargando={cargandoRegistros}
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
            delta={ultimoVigente ? deltaContra(capitalTrabajo(ultimoVigente), anteriorVigente && capitalTrabajo(anteriorVigente)) : null}
            serie={ultimos12.map(capitalTrabajo)}
            cargando={cargandoRegistros}
          />
        </li>
      </ul>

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
        }}
        cargando={cargandoRegistros}
        acciones={<RangeTabs etiqueta="Rango de periodos" opciones={RANGOS} valor={rango} onCambio={setRango} />}
      />

      <WaterfallChart
        titulo={ultimoVigente ? `De los ingresos a la utilidad · ${formatMesLargo(ultimoVigente.periodo)}` : 'De los ingresos a la utilidad'}
        ayudaTema="De los ingresos a la utilidad"
        ayudaTexto={AYUDA_FINANCIERO_VISTAS.cascada}
        pasos={ultimoVigente ? pasosCascada(ultimoVigente) : []}
        unidad="MONEDA"
      />

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-line/70 bg-surface p-3.5">
          <div className="relative min-w-0 flex-1">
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
              className="min-h-10 w-full rounded-md border border-line bg-card py-2 pl-9 pr-2.5 text-[13px]"
            />
          </div>
          <select
            aria-label="Estado"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value as typeof filtroEstado)}
            className="min-h-10 rounded-md border border-line bg-card px-2.5 text-[13px]"
          >
            <option value="todos">Todos los estados</option>
            <option value="VIGENTE">Vigente</option>
            <option value="BORRADOR">Borrador</option>
            <option value="REEMPLAZADO">Reemplazado</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-ink-500">
                <th scope="col" className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Periodo</th>
                <th scope="col" className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">Versión</th>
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
                <tr key={r.id} className="border-t border-line/70">
                  <td className="px-3.5 py-2.5 font-semibold whitespace-nowrap">{formatPeriodo(r.periodo)}</td>
                  <td className="num px-3.5 py-2.5 text-ink-700">v{r.version}</td>
                  <td className="px-3.5 py-2.5">
                    <Badge className={ESTADO_BADGE[r.estado]}>
                      {ESTADO_REGISTRO[r.estado]}
                    </Badge>
                  </td>
                  <td className="num px-3.5 py-2.5 text-right">{formatUSD(r.ingresosOperacionales)}</td>
                  <td className="num px-3.5 py-2.5 text-right">{formatUSD(gastosTotales(r))}</td>
                  <td className="num px-3.5 py-2.5 text-right font-semibold">{formatUSD(utilidadNeta(r))}</td>
                  <td className="px-3.5 py-2.5 text-[12.5px] font-semibold">
                    {balanceCuadrado(r) ? (
                      <span className="text-emerald-deep">✓ Cuadrado</span>
                    ) : (
                      <span className="text-destructive">⚠ Descuadrado</span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/app/financiero/${r.id}`)}
                        aria-label={`Ver periodo ${formatPeriodo(r.periodo)}`}
                        title="Ver"
                        className="grid h-8.5 w-8.5 place-items-center rounded-md border border-line bg-card text-ink-700"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {r.estado === 'BORRADOR' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/financiero/${r.id}/editar`)}
                          aria-label={`Continuar carga del periodo ${formatPeriodo(r.periodo)}`}
                          title="Continuar"
                          className="grid h-8.5 w-8.5 place-items-center rounded-md border border-navy-600 bg-navy-600 text-white"
                        >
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

    </section>
  )
}
