import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, List, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import type { EstadoObligacion, ObligacionEmpresa } from '@/portal/types'
import { formatPeriodo, formatUSD } from '@/portal/financiero/formato'
import { obligacionPorCodigo } from './catalogo'
import { diasHasta, estadoObligacion, HOY_OBLIGACIONES } from './calculo'
import { ESTADO_OBLIGACION_BADGE, ESTADO_OBLIGACION_DOT, ESTADO_OBLIGACION_LABEL, ESTADO_OBLIGACION_SWATCH } from './estado-estilo'
import { construirCeldasMes, diasSemanaLabels } from './calendario'
import { formatDias, formatFecha } from './formato'
import { Card } from '@/portal/components/Card'
import { Badge } from '@/portal/components/Badge'

type ObligacionVista = {
  obligacion: ObligacionEmpresa
  titulo: string
  nota: string | null
  formulario: string
  estado: EstadoObligacion
}

// Solo para la etiqueta del mes del calendario (mesLabel) — no se comparte con formatFecha en ./formato.
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

const MESES_CORTOS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']

function textoPlazo(dias: number): string {
  if (dias === 0) return 'Vence hoy'
  if (dias === 1) return 'Vence mañana'
  if (dias > 1) return `En ${dias} días`
  return `Hace ${Math.abs(dias)} ${dias === -1 ? 'día' : 'días'}`
}

function fechaLocalISO(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function ObligacionesScreen() {
  const navigate = useNavigate()
  const {
    empresaActiva,
    obligacionesEmpresa,
    serverOwnedCompanyIds,
    obligationsLoading,
    obligationsError,
    refreshCompanyObligations,
    generateCompanyObligations,
  } = usePortalData()
  const esEmpresaPersistida = serverOwnedCompanyIds.has(empresaActiva.id)
  const [generando, setGenerando] = useState(false)
  const [errorGeneracion, setErrorGeneracion] = useState<string | null>(null)
  const [resultadoGeneracion, setResultadoGeneracion] = useState<string | null>(null)
  const hoy = useMemo(
    () => esEmpresaPersistida ? fechaLocalISO() : HOY_OBLIGACIONES,
    [esEmpresaPersistida],
  )
  useEffect(() => {
    if (esEmpresaPersistida) void refreshCompanyObligations(empresaActiva.id)
  }, [empresaActiva.id, esEmpresaPersistida, refreshCompanyObligations])
  const [vista, setVista] = useState<'calendario' | 'lista'>('calendario')
  const [filtroLista, setFiltroLista] = useState<'todas' | EstadoObligacion>('todas')
  const hoyDate = useMemo(() => new Date(`${hoy}T00:00:00`), [hoy])
  // El mes visible sigue a "hoy" hasta que la persona navega; así no queda fijado en la fecha de demostración
  // usada mientras se confirma la empresa.
  const [mesElegido, setMesElegido] = useState<{ anio: number; mes: number } | null>(null)
  const mesHoy = { anio: hoyDate.getFullYear(), mes: hoyDate.getMonth() + 1 }
  const mesMostrado = mesElegido ?? mesHoy

  const items: ObligacionVista[] = useMemo(() => {
    const lista = obligacionesEmpresa[empresaActiva.id] ?? []
    return lista
      .map((o): ObligacionVista => {
        const catalogo = obligacionPorCodigo(o.obligacionCodigo)
        const nombreBase = catalogo?.nombre ?? o.obligacionCodigo
        return {
          obligacion: o,
          titulo: nombreBase,
          nota: o.notas ?? null,
          formulario: catalogo?.formulario ?? '—',
          estado: estadoObligacion(o, hoy),
        }
      })
      .sort((a, b) => a.obligacion.fechaLimite.localeCompare(b.obligacion.fechaLimite))
  }, [obligacionesEmpresa, empresaActiva.id, hoy])

  const vencidas = items.filter((i) => i.estado === 'VENCIDA')
  const proximas = items.filter((i) => i.estado === 'PROXIMA')
  const pasadas = items.filter((i) => diasHasta(i.obligacion.fechaLimite, hoy) < 0)
  const cumplidasATiempo = pasadas.filter((i) => i.estado === 'CUMPLIDA')
  const cumplimientoPct = pasadas.length === 0 ? 100 : Math.round((cumplidasATiempo.length / pasadas.length) * 100)
  const montoVencido = vencidas.reduce((suma, i) => suma + (i.obligacion.montoEstimado ?? 0), 0)
  const proximaMasCercana = proximas[0]

  const kpis = [
    {
      titulo: 'Cumplimiento',
      valor: `${cumplimientoPct}%`,
      sub: `${cumplidasATiempo.length} de ${pasadas.length} cumplidas`,
    },
    {
      titulo: 'Próximas a vencer',
      valor: String(proximas.length),
      sub: proximaMasCercana
        ? `${proximaMasCercana.titulo} · ${formatFecha(proximaMasCercana.obligacion.fechaLimite)}`
        : 'Ninguna en los próximos 15 días',
    },
    {
      titulo: 'Vencidas',
      valor: String(vencidas.length),
      sub: vencidas.length === 0 ? 'Sin obligaciones vencidas' : `${formatUSD(montoVencido)} en mora`,
    },
  ]

  const irADetalle = (id: string) => navigate(`/app/obligaciones/${id}`)
  const irAMarketplace = () => navigate('/app/marketplace')

  const cambiarAListaFiltrada = (filtro: EstadoObligacion) => {
    setVista('lista')
    setFiltroLista(filtro)
  }

  const listaFiltrada = filtroLista === 'todas' ? items : items.filter((i) => i.estado === filtroLista)
  const celdas = construirCeldasMes(mesMostrado.anio, mesMostrado.mes)
  const celdasConItems = celdas.map((c) => ({
    ...c,
    items: items.filter((i) => i.obligacion.fechaLimite === c.fecha),
  }))
  const mesLabel = `${MESES[mesMostrado.mes - 1].charAt(0).toUpperCase()}${MESES[mesMostrado.mes - 1].slice(1)} ${mesMostrado.anio}`

  const mesAnterior = () => {
    const m = mesMostrado
    setMesElegido(m.mes === 1 ? { anio: m.anio - 1, mes: 12 } : { anio: m.anio, mes: m.mes - 1 })
  }
  const mesSiguiente = () => {
    const m = mesMostrado
    setMesElegido(m.mes === 12 ? { anio: m.anio + 1, mes: 1 } : { anio: m.anio, mes: m.mes + 1 })
  }
  const enMesActual = mesMostrado.anio === mesHoy.anio && mesMostrado.mes === mesHoy.mes
  const agenda = [...vencidas, ...proximas, ...items.filter((i) => i.estado === 'PENDIENTE' && diasHasta(i.obligacion.fechaLimite, hoy) >= 0)]
    .filter((v, idx, arr) => arr.findIndex((x) => x.obligacion.id === v.obligacion.id) === idx)
    .sort((a, b) => a.obligacion.fechaLimite.localeCompare(b.obligacion.fechaLimite))
    .slice(0, 6)

  const generarCalendario = async () => {
    setGenerando(true)
    setErrorGeneracion(null)
    setResultadoGeneracion(null)
    try {
      const resultado = await generateCompanyObligations(empresaActiva.id)
      const resumen = resultado.created_count > 0
        ? `Se generaron ${resultado.created_count} obligaciones; ${resultado.existing_count} ya existían.`
        : resultado.skipped.length > 0
          ? 'No se generaron obligaciones porque faltan reglas revisadas y vigentes.'
          : 'No había obligaciones nuevas para generar.'
      const razones = resultado.skipped.map((item) => `${item.codigo}: ${item.reason}`).join(' ')
      setResultadoGeneracion(razones ? `${resumen} ${razones}` : resumen)
    } catch (error) {
      setErrorGeneracion(error instanceof Error ? error.message : 'No pudimos generar el calendario.')
    } finally {
      setGenerando(false)
    }
  }

  const vencidaMasAntigua = vencidas[0]

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Obligaciones tributarias</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            Calendario de vencimientos generado según tu tipo de contribuyente y el noveno dígito del RUC.
          </p>
        </div>
        {esEmpresaPersistida && (
          <button
            type="button"
            onClick={() => void generarCalendario()}
            disabled={generando || obligationsLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card px-4 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${generando ? 'animate-spin' : ''}`} aria-hidden="true" />
            {generando ? 'Generando…' : 'Generar calendario'}
          </button>
        )}
      </div>

      {esEmpresaPersistida && (obligationsLoading || obligationsError || errorGeneracion || resultadoGeneracion) && (
        <div className="flex flex-wrap items-center gap-3" aria-live="polite">
          {obligationsLoading && <span className="text-[13px] text-ink-500">Cargando obligaciones…</span>}
          {obligationsError && (
            <div role="alert" className="flex items-center gap-2 text-[13px] text-destructive">
              <span>{obligationsError}</span>
              <button type="button" onClick={() => void refreshCompanyObligations(empresaActiva.id)} className="font-semibold underline">
                Reintentar
              </button>
            </div>
          )}
          {errorGeneracion && (
            <div role="alert" className="flex items-center gap-2 text-[13px] text-destructive">
              <span>{errorGeneracion}</span>
              <button type="button" onClick={() => void generarCalendario()} disabled={generando} className="font-semibold underline">
                Reintentar
              </button>
            </div>
          )}
          {resultadoGeneracion && <p role="status" className="text-[13px] text-ink-700">{resultadoGeneracion}</p>}
        </div>
      )}

      {vencidaMasAntigua && (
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
              {vencidaMasAntigua.titulo} venció hace {formatDias(diasHasta(vencidaMasAntigua.obligacion.fechaLimite, hoy))}
              {montoVencido > 0 ? ` · ${formatUSD(montoVencido)} estimado en mora` : ''}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => irADetalle(vencidaMasAntigua.obligacion.id)}
            className="inline-flex min-h-10 w-full items-center justify-center gap-1 rounded-lg bg-destructive px-3.5 text-[13px] font-semibold text-white hover:opacity-90 sm:w-auto"
          >
            Ver detalle
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>
      )}

      <ul className="stagger-children grid grid-cols-1 gap-3.5 sm:grid-cols-3" aria-label="Resumen">
        <li className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
          <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-700">
            <span className="grid size-7 place-items-center rounded-lg bg-navy-100 text-navy-700" aria-hidden="true"><ShieldCheck className="size-4" /></span>
            {kpis[0]!.titulo}
          </span>
          <span className="num font-display text-[26px] font-bold leading-tight">{kpis[0]!.valor}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
            <span className={`block h-full rounded-full ${cumplimientoPct >= 80 ? 'bg-emerald-brand' : cumplimientoPct >= 50 ? 'bg-amber-brand' : 'bg-destructive'}`} style={{ width: `${cumplimientoPct}%` }} />
          </span>
          <span className="text-[12.5px] text-ink-500">{kpis[0]!.sub}</span>
        </li>
        <li className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
          <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-700">
            <span className="grid size-7 place-items-center rounded-lg bg-amber-brand/15 text-amber-deep dark:text-amber-brand" aria-hidden="true"><CalendarClock className="size-4" /></span>
            {kpis[1]!.titulo}
          </span>
          <span className="num font-display text-[26px] font-bold leading-tight">{kpis[1]!.valor}</span>
          <span className="text-[12.5px] text-ink-500">
            {proximaMasCercana
              ? `${proximaMasCercana.titulo} · ${formatFecha(proximaMasCercana.obligacion.fechaLimite)}`
              : 'Ninguna en los próximos 15 días'}
          </span>
        </li>
        <li className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
          <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-700">
            <span className="grid size-7 place-items-center rounded-lg bg-destructive/12 text-destructive" aria-hidden="true"><TriangleAlert className="size-4" /></span>
            {kpis[2]!.titulo}
          </span>
          <span className={`num font-display text-[26px] font-bold leading-tight ${vencidas.length > 0 ? 'text-destructive' : ''}`}>{kpis[2]!.valor}</span>
          <span className="text-[12.5px] text-ink-500">{kpis[2]!.sub}</span>
        </li>
      </ul>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[2fr_1fr]">
        <Card as="section" padding="lg" className="rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold">Calendario de vencimientos</h2>
            <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Tipo de vista">
              <button
                type="button"
                onClick={() => setVista('calendario')}
                aria-pressed={vista === 'calendario'}
                aria-label="Vista de calendario"
                className={`inline-flex min-h-8.5 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold ${vista === 'calendario' ? 'bg-navy-600 text-white' : 'text-ink-700 hover:bg-surface'}`}
              >
                <CalendarDays className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline" aria-hidden="true">Calendario</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVista('lista')
                  setFiltroLista('todas')
                }}
                aria-pressed={vista === 'lista'}
                aria-label="Vista de lista"
                className={`inline-flex min-h-8.5 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold ${vista === 'lista' ? 'bg-navy-600 text-white' : 'text-ink-700 hover:bg-surface'}`}
              >
                <List className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline" aria-hidden="true">Lista</span>
              </button>
            </div>
          </div>

          {vista === 'calendario' ? (
            <div className="mt-3.5">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={mesAnterior} aria-label="Mes anterior" className="grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-700 hover:bg-surface">
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={mesSiguiente} aria-label="Mes siguiente" className="grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-700 hover:bg-surface">
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <strong className="text-[15px]" aria-live="polite">{mesLabel}</strong>
                <button
                  type="button"
                  onClick={() => setMesElegido(null)}
                  disabled={enMesActual}
                  className="min-h-9 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-ink-700 hover:bg-surface disabled:opacity-40"
                >
                  Hoy
                </button>
              </div>
              <div className="mt-3 overflow-x-auto">
                <div className="grid min-w-[420px] grid-cols-7 gap-1.5">
                  {diasSemanaLabels().map((d) => (
                    <span key={d} className="pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                      {d}
                    </span>
                  ))}
                  {celdasConItems.map((c) => {
                    const esHoy = c.fecha === hoy
                    return (
                      <div
                        key={c.fecha}
                        className={`flex min-h-17 flex-col gap-0.5 rounded-lg border p-1 ${
                          esHoy ? 'border-navy-600 ring-1 ring-navy-600' : 'border-line'
                        } ${c.delMes ? 'bg-card' : 'bg-surface/60'}`}
                      >
                        <span
                          className={`grid size-5 place-items-center rounded-full text-[11px] ${
                            esHoy ? 'bg-navy-600 font-bold text-white' : c.delMes ? 'text-ink-700' : 'text-ink-500'
                          }`}
                        >
                          {c.numero}
                        </span>
                        {c.items.map((i) => (
                          <button
                            key={i.obligacion.id}
                            type="button"
                            onClick={() => irADetalle(i.obligacion.id)}
                            title={`${i.titulo} · vence ${formatFecha(i.obligacion.fechaLimite)} · ${ESTADO_OBLIGACION_LABEL[i.estado]}`}
                            aria-label={`${i.titulo}, vence ${formatFecha(i.obligacion.fechaLimite)}, ${ESTADO_OBLIGACION_LABEL[i.estado]}`}
                            className={`truncate rounded px-1 py-0.5 text-left text-[10.5px] font-semibold ${ESTADO_OBLIGACION_BADGE[i.estado]}`}
                          >
                            {i.titulo}
                          </button>
                        ))}
                      </div>
                    )
                  })}
                </div>
              </div>
              {items.length === 0 && (
                <p className="mt-3 text-center text-[13px] text-ink-500">No existen obligaciones generadas</p>
              )}
              <div className="mt-3 flex flex-wrap gap-3 text-[12px] text-ink-700">
                {(['CUMPLIDA', 'PROXIMA', 'VENCIDA', 'PENDIENTE'] as EstadoObligacion[]).map((estado) => (
                  <span key={estado} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm border ${ESTADO_OBLIGACION_SWATCH[estado]}`} />
                    {estado === 'PENDIENTE' ? 'Pendiente / No aplica' : ESTADO_OBLIGACION_LABEL[estado]}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3.5 flex flex-col gap-2.5">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
                {(['todas', 'VENCIDA', 'PROXIMA', 'PENDIENTE', 'CUMPLIDA'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filtroLista === f}
                    onClick={() => setFiltroLista(f)}
                    className={`min-h-8.5 rounded-full border px-3 text-[12.5px] font-semibold ${
                      filtroLista === f ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:border-ink-500'
                    }`}
                  >
                    {f === 'todas' ? 'Todas' : ESTADO_OBLIGACION_LABEL[f]}
                  </button>
                ))}
              </div>
              {listaFiltrada.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-ink-500">
                  {items.length === 0
                    ? 'No existen obligaciones generadas'
                    : 'Ninguna obligación coincide con el filtro seleccionado.'}
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {listaFiltrada.map((i) => (
                    <li key={i.obligacion.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3.5">
                      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${ESTADO_OBLIGACION_DOT[i.estado]}`} />
                      <div className="min-w-0 flex-1 basis-[14rem]">
                        <p className="text-[14px] font-semibold leading-snug">{i.titulo}</p>
                        <p className="mt-0.5 text-[12.5px] text-ink-500">
                          {i.formulario} · {formatPeriodo(i.obligacion.periodo)} · vence {formatFecha(i.obligacion.fechaLimite)}
                        </p>
                      </div>
                      <span className="num text-[13.5px] font-semibold">
                        {i.obligacion.montoEstimado !== undefined ? formatUSD(i.obligacion.montoEstimado) : '—'}
                      </span>
                      <Badge className={ESTADO_OBLIGACION_BADGE[i.estado]}>
                        {ESTADO_OBLIGACION_LABEL[i.estado]}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => irADetalle(i.obligacion.id)}
                        className="min-h-9 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-navy-700 hover:bg-surface dark:text-white"
                      >
                        Ver detalle
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>

        <Card as="section" padding="lg" aria-labelledby="agenda-titulo" className="flex flex-col rounded-2xl">
          <h2 id="agenda-titulo" className="text-[16px] font-semibold">Próximos vencimientos</h2>
          {agenda.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-[13.5px] text-ink-700">
              <CircleCheck className="size-4 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
              Sin obligaciones pendientes por ahora.
            </p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {agenda.map((i) => {
                const dias = diasHasta(i.obligacion.fechaLimite, hoy)
                const [anio, mes, dia] = i.obligacion.fechaLimite.split('-').map(Number)
                return (
                  <li key={i.obligacion.id}>
                    <button
                      type="button"
                      onClick={() => irADetalle(i.obligacion.id)}
                      className="flex w-full items-center gap-3 rounded-xl border border-line p-2.5 text-left transition-colors hover:bg-surface"
                    >
                      <span
                        className={`flex w-12 shrink-0 flex-col items-center rounded-lg py-1.5 ${ESTADO_OBLIGACION_BADGE[i.estado]}`}
                        aria-hidden="true"
                      >
                        <span className="text-[10.5px] font-bold">{MESES_CORTOS[(mes ?? 1) - 1]}</span>
                        <span className="num font-display text-[18px] font-bold leading-none">{dia}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-ink-900">{i.titulo}</span>
                        <span className="block text-[12px] text-ink-500">
                          {formatPeriodo(i.obligacion.periodo)}
                          {i.obligacion.montoEstimado !== undefined ? ` · ${formatUSD(i.obligacion.montoEstimado)}` : ''}
                        </span>
                        <span className="sr-only">{`, vence ${dia}/${mes}/${anio}`}</span>
                      </span>
                      <span
                        className={`shrink-0 text-[12px] font-semibold ${
                          i.estado === 'VENCIDA' ? 'text-destructive' : i.estado === 'PROXIMA' ? 'text-amber-deep dark:text-amber-brand' : 'text-ink-500'
                        }`}
                      >
                        {textoPlazo(dias)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
          <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3.5 [&:not(:first-child)]:mt-4">
            <button
              type="button"
              onClick={() => cambiarAListaFiltrada('CUMPLIDA')}
              className="min-h-9 rounded-lg px-2.5 text-[12.5px] font-semibold text-navy-600 hover:bg-navy-100 dark:text-navy-100 dark:hover:bg-white/10"
            >
              Ver historial de cumplidas
            </button>
            <button
              type="button"
              onClick={irAMarketplace}
              className="min-h-9 rounded-lg px-2.5 text-[12.5px] font-semibold text-navy-600 hover:bg-navy-100 dark:text-navy-100 dark:hover:bg-white/10"
            >
              Buscar asesor tributario
            </button>
          </div>
        </Card>
      </div>

      {items.some((i) => i.nota) && (
        <p className="text-[12px] leading-relaxed text-ink-500">
          {Array.from(new Set(items.map((i) => i.nota).filter(Boolean))).join(' · ')}
        </p>
      )}
    </section>
  )
}
