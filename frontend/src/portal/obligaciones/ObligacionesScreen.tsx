import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Info, List, RefreshCw, TriangleAlert } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import type { EstadoObligacion, ObligacionEmpresa } from '@/portal/types'
import { formatPeriodoRango } from '@/portal/financiero/formato'
import { obligacionPorCodigo } from './catalogo'
import { diasHasta, estadoObligacion, hoyObligaciones } from './calculo'
import { ESTADO_OBLIGACION_BADGE, ESTADO_OBLIGACION_LABEL } from './estado-estilo'
import { mensajeGeneracion } from './mensajes-generacion'
import { construirCeldasMes, diasSemanaLabels } from './calendario'
import { formatDias, formatFecha } from './formato'
import { Card } from '@/portal/components/Card'
import { Badge } from '@/portal/components/Badge'
import { ObligacionesTimeline, ProgressRing } from '@/portal/viz'
import { ContadorDias } from './ContadorDias'
import { AYUDA_OBLIGACIONES } from './ayudas-campos'
import { etiquetaMonto, formatoMonto, montoConfirmado, resumirMontos } from './montos'

type ObligacionVista = {
  obligacion: ObligacionEmpresa
  titulo: string
  formulario: string
  estado: EstadoObligacion
}

const PRIORIDAD: EstadoObligacion[] = ['VENCIDA', 'PROXIMA', 'PENDIENTE', 'CUMPLIDA', 'NO_APLICA']

const ESTADO_PUNTO: Record<EstadoObligacion, string> = {
  CUMPLIDA: 'bg-navy-600',
  // Ámbar más oscuro que amber-deep: la celda lleva texto blanco y debe llegar a 4.5:1.
  PROXIMA: 'bg-[oklch(0.5_0.105_70)]',
  VENCIDA: 'bg-destructive',
  PENDIENTE: 'bg-ink-500',
  NO_APLICA: 'bg-ink-500/40',
}

// Solo para la etiqueta del mes del calendario (mesLabel) — no se comparte con formatFecha en ./formato.
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

function fechaISODeMes(anio: number, mes: number, dia: number): string {
  return new Date(Date.UTC(anio, mes - 1, dia)).toISOString().slice(0, 10)
}

function mensajeRetiroPerfil(motivo: ObligacionEmpresa['motivoRetiro']): string {
  switch (motivo) {
    case 'PROFILE_MISMATCH':
      return 'Tu perfil confirmado ya no coincide con las condiciones de esta obligación.'
    case 'PROFILE_PERIODICITY_CHANGED':
      return 'La periodicidad cambió con el perfil confirmado. Esta instancia se conserva en el historial.'
    case 'PROFILE_PERIODICITY_NOT_APPLICABLE':
      return 'Con tu perfil confirmado, esta obligación ya no corresponde.'
    default:
      return 'Se revisó esta obligación tras confirmar un cambio en el perfil.'
  }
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
  const [resultadoGeneracion, setResultadoGeneracion] = useState<{ resumen: string; detalles: string[] } | null>(null)
  const hoy = useMemo(() => hoyObligaciones(esEmpresaPersistida), [esEmpresaPersistida])
  useEffect(() => {
    if (esEmpresaPersistida) void refreshCompanyObligations(empresaActiva.id)
  }, [empresaActiva.id, esEmpresaPersistida, refreshCompanyObligations])
  const [vista, setVista] = useState<'calendario' | 'lista'>('calendario')
  const [filtroLista, setFiltroLista] = useState<'todas' | EstadoObligacion>('todas')
  const hoyDate = useMemo(() => new Date(`${hoy}T00:00:00`), [hoy])
  // El mes visible sigue a "hoy" hasta que la persona navega: si se fijara al montar, quedaría en el
  // mes de la fecha de demostración usada mientras se confirma que la empresa está guardada.
  const [mesElegido, setMesElegido] = useState<{ anio: number; mes: number } | null>(null)
  const mesMostrado = mesElegido ?? { anio: hoyDate.getFullYear(), mes: hoyDate.getMonth() + 1 }
  useEffect(() => {
    if (!esEmpresaPersistida) return
    const mesInicial = hoyDate.getFullYear() * 12 + hoyDate.getMonth() + 1
    const mesConsultado = mesMostrado.anio * 12 + mesMostrado.mes
    if (mesConsultado >= mesInicial && mesConsultado <= mesInicial + 11) return
    const ultimoDia = new Date(Date.UTC(mesMostrado.anio, mesMostrado.mes, 0)).getUTCDate()
    void refreshCompanyObligations(
      empresaActiva.id,
      fechaISODeMes(mesMostrado.anio, mesMostrado.mes, 1),
      fechaISODeMes(mesMostrado.anio, mesMostrado.mes, ultimoDia),
    )
  }, [empresaActiva.id, esEmpresaPersistida, hoyDate, mesMostrado.anio, mesMostrado.mes, refreshCompanyObligations])
  const [diaSeleccionado, setDiaSeleccionado] = useState<string | null>(null)

  const items: ObligacionVista[] = useMemo(() => {
    const lista = obligacionesEmpresa[empresaActiva.id] ?? []
    return lista
      .map((o): ObligacionVista => {
        const catalogo = obligacionPorCodigo(o.obligacionCodigo)
        const nombreBase = catalogo?.nombre ?? o.obligacionCodigo
        return {
          obligacion: o,
          titulo: nombreBase,
          formulario: catalogo?.formulario ?? '—',
          estado: estadoObligacion(o, hoy),
        }
      })
      .sort((a, b) => a.obligacion.fechaLimite.localeCompare(b.obligacion.fechaLimite))
  }, [obligacionesEmpresa, empresaActiva.id, hoy])

  const vencidas = items.filter((i) => i.estado === 'VENCIDA')
  const proximas = items.filter((i) => i.estado === 'PROXIMA')
  const pasadas = items.filter((i) => i.estado !== 'NO_APLICA' && diasHasta(i.obligacion.fechaLimite, hoy) < 0)
  const cumplidasATiempo = pasadas.filter((i) => i.estado === 'CUMPLIDA')
  const cumplimientoPct = pasadas.length === 0 ? null : Math.round((cumplidasATiempo.length / pasadas.length) * 100)
  const resumenMontosVencidos = resumirMontos(vencidas.map((item) => item.obligacion))
  const proximaMasCercana = proximas[0]

  const notas = [...new Set(items.map((i) => i.obligacion.notas).filter((n): n is string => Boolean(n)))]
  const delMes = items.filter((i) => i.estado !== 'NO_APLICA' && i.obligacion.fechaLimite.slice(0, 7) === hoy.slice(0, 7))
  const cumplidasDelMes = delMes.filter((i) => i.estado === 'CUMPLIDA').length
  const diasProxima = proximaMasCercana ? diasHasta(proximaMasCercana.obligacion.fechaLimite, hoy) : null
  const itemsDia = diaSeleccionado ? items.filter((i) => i.obligacion.fechaLimite === diaSeleccionado) : []

  const kpis = [
    {
      titulo: 'Cumplimiento',
      valor: cumplimientoPct === null ? '—' : `${cumplimientoPct}%`,
      sub: pasadas.length === 0
        ? 'Sin obligaciones para el periodo'
        : `${cumplidasATiempo.length} de ${pasadas.length} cumplidas`,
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
      sub: vencidas.length === 0
        ? 'Sin obligaciones vencidas'
        : resumenMontosVencidos.sinMonto > 0
          ? `${formatoMonto(resumenMontosVencidos.subtotal)} subtotal conocido · ${resumenMontosVencidos.sinMonto} sin monto confirmado`
          : `${formatoMonto(resumenMontosVencidos.subtotal)} en obligaciones vencidas`,
    },
  ]

  const irADetalle = (id: string) => navigate(`/app/obligaciones/${id}`)
  const irAMarketplace = () => navigate('/app/marketplace')

  const cambiarAListaFiltrada = (filtro: EstadoObligacion) => {
    setVista('lista')
    setFiltroLista(filtro)
  }

  const listaFiltrada = filtroLista === 'todas' ? items : items.filter((i) => i.estado === filtroLista)
  const resumenMontosVisibles = resumirMontos(listaFiltrada.map((item) => item.obligacion))

  const alertasVencidas = vencidas
    .map((i) => ({
      id: i.obligacion.id,
      etiqueta: 'Vencida',
      texto: `${i.titulo} venció hace ${formatDias(diasHasta(i.obligacion.fechaLimite, hoy))}.`,
      estado: i.estado,
    }))
    .slice(0, 4)

  const celdas = construirCeldasMes(mesMostrado.anio, mesMostrado.mes)
  const celdasConItems = celdas.map((c) => ({
    ...c,
    items: items.filter((i) => i.estado !== 'NO_APLICA' && i.obligacion.fechaLimite === c.fecha),
  }))
  const mesLabel = `${MESES[mesMostrado.mes - 1].charAt(0).toUpperCase()}${MESES[mesMostrado.mes - 1].slice(1)} ${mesMostrado.anio}`

  const mesAnterior = () =>
    setMesElegido(mesMostrado.mes === 1 ? { anio: mesMostrado.anio - 1, mes: 12 } : { anio: mesMostrado.anio, mes: mesMostrado.mes - 1 })
  const mesSiguiente = () =>
    setMesElegido(mesMostrado.mes === 12 ? { anio: mesMostrado.anio + 1, mes: 1 } : { anio: mesMostrado.anio, mes: mesMostrado.mes + 1 })

  const generarCalendario = async () => {
    setGenerando(true)
    setErrorGeneracion(null)
    setResultadoGeneracion(null)
    try {
      const resultado = await generateCompanyObligations(empresaActiva.id)
      setResultadoGeneracion(mensajeGeneracion(resultado))
    } catch (error) {
      setErrorGeneracion(error instanceof Error ? error.message : 'No pudimos generar el calendario.')
    } finally {
      setGenerando(false)
    }
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Obligaciones tributarias</h1>
          <div className="mt-1.5 flex items-center gap-1.5">
            <p className="text-[14.5px] text-ink-700">
              Calendario de vencimientos generado según tu tipo de contribuyente y el noveno dígito del RUC.
            </p>
            <AyudaInfo tema="Noveno dígito del RUC" texto={AYUDA_OBLIGACIONES.novenoDigito} />
          </div>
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
          {resultadoGeneracion && (
            <div role="status" className="w-full rounded-lg border border-line bg-surface/70 px-4 py-3 text-[13px] text-ink-700">
              <p className="font-semibold text-ink-900">{resultadoGeneracion.resumen}</p>
              {resultadoGeneracion.detalles.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                  {resultadoGeneracion.detalles.map((d) => <li key={d}>{d}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {notas.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-line bg-surface p-3 text-[13px] leading-relaxed text-ink-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
          <span>{notas.join(' ')}</span>
        </p>
      )}

      {alertasVencidas.length > 0 && (
        <section
          aria-label="Vencidas sin cumplir"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3.5"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-destructive/15 text-destructive" aria-hidden="true">
            <TriangleAlert className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1 basis-[min(100%,16rem)]">
            <p className="text-[14px] font-semibold text-ink-900">
              {alertasVencidas.length === 1 ? 'Tienes una obligación vencida' : `Tienes ${alertasVencidas.length} obligaciones vencidas`}
            </p>
            <p className="text-[13px] text-ink-700">{alertasVencidas[0]!.texto}</p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            {alertasVencidas.length > 1 && (
              <button
                type="button"
                onClick={() => cambiarAListaFiltrada('VENCIDA')}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-destructive/30 bg-card px-3.5 text-[13px] font-semibold text-destructive sm:flex-none"
              >
                Ver todas
              </button>
            )}
            <button
              type="button"
              onClick={() => irADetalle(alertasVencidas[0]!.id)}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-destructive px-3.5 text-[13px] font-semibold text-white hover:opacity-90 sm:flex-none"
            >
              Ver detalle
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Card className="flex min-h-[122px] items-center gap-4">
          <ProgressRing
            valor={delMes.length === 0 ? 0 : cumplidasDelMes / delMes.length}
            etiqueta={delMes.length === 0 ? '—' : `${cumplidasDelMes}/${delMes.length}`}
            detalle="este mes"
            tamano="md"
            tono="neutro"
          />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-500">{kpis[0].titulo}<AyudaInfo tema="Cumplimiento del mes" texto={AYUDA_OBLIGACIONES.cumplimiento} /></p>
            <p className="num text-[28px] font-semibold leading-tight text-ink-900">{kpis[0].valor}</p>
            <p className="text-[12px] leading-snug text-ink-500">{kpis[0].sub}</p>
          </div>
        </Card>
        <Card className="flex min-h-[122px] flex-col gap-1.5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-500">{kpis[1].titulo}<AyudaInfo tema="Próximas a vencer" texto={AYUDA_OBLIGACIONES.proximas} /></p>
          <p className="num text-[28px] font-semibold leading-tight text-ink-900">{kpis[1].valor}</p>
          {diasProxima !== null && proximaMasCercana ? (
            <p className="text-[12px] leading-snug text-ink-700">
              <span className="font-semibold text-amber-deep">
                {diasProxima === 0 ? 'Hoy' : <>En <ContadorDias dias={diasProxima} /></>}
              </span>{' '}
              vence {proximaMasCercana.titulo}
            </p>
          ) : (
            <p className="text-[12px] leading-snug text-ink-500">{kpis[1].sub}</p>
          )}
          {proximas.length > 0 && (
            <button
              type="button"
              onClick={() => cambiarAListaFiltrada('PROXIMA')}
              className="mt-auto inline-flex w-fit items-center gap-1 pt-1 text-[12.5px] font-semibold text-navy-600 hover:underline"
            >
              Ver próximas
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </Card>
        <Card className="flex min-h-[122px] flex-col gap-1.5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-500">{kpis[2].titulo}<AyudaInfo tema="Obligaciones vencidas" texto={AYUDA_OBLIGACIONES.vencidas} /></p>
          <p className={`num text-[28px] font-semibold leading-tight ${vencidas.length > 0 ? 'text-destructive' : 'text-ink-900'}`}>{kpis[2].valor}</p>
          <p aria-label="Resumen de montos vencidos" className="text-[12px] leading-snug text-ink-500">{kpis[2].sub}</p>
          {vencidas.length > 0 && (
            <button
              type="button"
              onClick={() => cambiarAListaFiltrada('VENCIDA')}
              className="mt-auto inline-flex w-fit items-center gap-1 pt-1 text-[12.5px] font-semibold text-destructive hover:underline"
            >
              Ver vencidas
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[2fr_1fr]">
        <Card as="section" padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[17px] font-semibold">Calendario de vencimientos</h2>
              <AyudaInfo tema="Calendario de vencimientos" texto={AYUDA_OBLIGACIONES.calendario} />
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setVista('calendario')}
                aria-pressed={vista === 'calendario'}
                aria-label="Vista de calendario"
                title="Calendario"
                className={`grid h-9.5 w-9.5 place-items-center rounded-lg ${vista === 'calendario' ? 'border border-navy-600 bg-navy-100 text-navy-700' : 'border border-line bg-card text-ink-700'}`}
              >
                <CalendarDays className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setVista('lista')
                  setFiltroLista('todas')
                }}
                aria-pressed={vista === 'lista'}
                aria-label="Vista de lista"
                title="Lista"
                className={`grid h-9.5 w-9.5 place-items-center rounded-lg ${vista === 'lista' ? 'border border-navy-600 bg-navy-100 text-navy-700' : 'border border-line bg-card text-ink-700'}`}
              >
                <List className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {vista === 'calendario' ? (
            <div className="mt-3.5">
              <div className="flex items-center justify-between gap-2.5">
                <button type="button" onClick={mesAnterior} aria-label="Mes anterior" className="grid h-9.5 w-9.5 place-items-center rounded-lg border border-line bg-card text-ink-700 hover:bg-surface">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <strong className="text-[14.5px]">{mesLabel}</strong>
                <button type="button" onClick={mesSiguiente} aria-label="Mes siguiente" className="grid h-9.5 w-9.5 place-items-center rounded-lg border border-line bg-card text-ink-700 hover:bg-surface">
                  <ChevronRight className="size-4" aria-hidden="true" />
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
                    const seleccionado = c.fecha === diaSeleccionado
                    const conItems = c.items.length > 0
                    const resumen = c.items.map((i) => `${i.titulo}, ${ESTADO_OBLIGACION_LABEL[i.estado]}`).join('; ')
                    const estadoCelda = PRIORIDAD.find((e) => c.items.some((i) => i.estado === e))
                    return (
                      <button
                        key={c.fecha}
                        type="button"
                        disabled={!conItems}
                        onClick={() => setDiaSeleccionado(seleccionado ? null : c.fecha)}
                        aria-pressed={conItems ? seleccionado : undefined}
                        aria-label={conItems ? `${formatFecha(c.fecha)}: ${resumen}` : formatFecha(c.fecha)}
                        title={conItems ? resumen : undefined}
                        className={`flex min-h-14 flex-col items-start justify-between rounded-lg border p-1.5 text-left transition-[box-shadow,transform,filter] duration-[var(--dur-fast)] enabled:hover:brightness-110 enabled:active:scale-[0.97] ${
                          conItems && estadoCelda
                            ? `${ESTADO_PUNTO[estadoCelda]} border-transparent text-white`
                            : `${c.delMes ? 'bg-card' : 'bg-surface/60'} ${esHoy ? 'border-navy-600' : 'border-line/70'}`
                        } ${seleccionado ? 'ring-2 ring-navy-600 ring-offset-2 ring-offset-card' : ''} ${esHoy && conItems ? 'outline outline-2 outline-offset-1 outline-navy-600' : ''}`}
                      >
                        <span className={`num text-[13px] ${conItems ? 'font-bold text-white' : esHoy ? 'font-bold text-navy-700' : c.delMes ? 'text-ink-700' : 'text-ink-500'}`}>{c.numero}</span>
                        {conItems && (
                          <span className="text-[11px] font-semibold leading-tight text-white">
                            {c.items.length === 1 ? ESTADO_OBLIGACION_LABEL[c.items[0]!.estado] : `${c.items.length} obligaciones`}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
              {diaSeleccionado && itemsDia.length > 0 && (
                <div className="mt-3 rounded-lg border border-line bg-surface/60 p-3">
                  <p className="text-[13px] font-semibold text-ink-900">Vencen el {formatFecha(diaSeleccionado)}</p>
                  <ul className="mt-2 flex flex-col gap-2">
                    {itemsDia.map((i) => (
                      <li key={i.obligacion.id} className="flex flex-wrap items-center gap-2.5">
                        <span className="min-w-0 flex-1 text-[13px] leading-snug text-ink-900">{i.titulo}</span>
                        <Badge className={ESTADO_OBLIGACION_BADGE[i.estado]}>{ESTADO_OBLIGACION_LABEL[i.estado]}</Badge>
                        <button type="button" onClick={() => irADetalle(i.obligacion.id)} className="min-h-9 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-navy-700">
                          Ver detalle
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {items.every((item) => item.estado === 'NO_APLICA') && (
                <p className="mt-3 text-center text-[13px] text-ink-500">
                  {items.length === 0
                    ? 'No existen obligaciones generadas'
                    : 'No hay vencimientos vigentes; las obligaciones revisadas permanecen en la lista.'}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-3 text-[12px] text-ink-700">
                {(['CUMPLIDA', 'PROXIMA', 'VENCIDA', 'PENDIENTE'] as EstadoObligacion[]).map((estado) => (
                  <span key={estado} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${ESTADO_PUNTO[estado]}`} />
                    {ESTADO_OBLIGACION_LABEL[estado]}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3.5 flex flex-col gap-2.5">
              {filtroLista !== 'todas' && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-100 px-2.5 py-1 text-[12px] font-semibold text-navy-700">
                    {ESTADO_OBLIGACION_LABEL[filtroLista]}
                    <button
                      type="button"
                      onClick={() => setFiltroLista('todas')}
                      aria-label="Quitar filtro y ver todas"
                      className="ml-0.5 text-navy-700"
                    >
                      ×
                    </button>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFiltroLista('todas')}
                    className="text-[12px] font-semibold text-navy-500"
                  >
                    Ver todas
                  </button>
                </div>
              )}
              {listaFiltrada.length > 0 && (
                <p role="status" aria-label="Resumen de montos visibles" className="rounded-lg border border-line bg-surface/60 px-3.5 py-2.5 text-[12.5px] text-ink-700">
                  Subtotal conocido de {resumenMontosVisibles.cantidad} obligaciones:{' '}
                  {formatoMonto(resumenMontosVisibles.subtotal)}.
                  {resumenMontosVisibles.sinMonto > 0
                    ? ` ${resumenMontosVisibles.sinMonto} sin monto confirmado.`
                    : ' Todos los montos aplicables están confirmados.'}
                </p>
              )}
              {listaFiltrada.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-ink-500">
                  {items.length === 0
                    ? 'No existen obligaciones generadas'
                    : 'Ninguna obligación coincide con el filtro seleccionado.'}
                </p>
              ) : (
                listaFiltrada.map((i) => (
                  <div key={i.obligacion.id} className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line/70 bg-card p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold leading-snug">{i.titulo}</p>
                      <p className="mt-1 text-[12px] text-ink-500">
                        {i.formulario} · {formatPeriodoRango(i.obligacion.periodo, i.obligacion.periodoHasta)} · {i.obligacion.estadoCalculo === 'LEGACY_SIN_VERSION' ? 'fecha referencial' : 'vence'} {formatFecha(i.obligacion.fechaLimite)}
                      </p>
                      {i.obligacion.retiradaPerfilEn && (
                        <p className="mt-1 text-[12px] text-ink-600">
                          Revisada el {formatFecha(i.obligacion.retiradaPerfilEn)}. {mensajeRetiroPerfil(i.obligacion.motivoRetiro)}
                        </p>
                      )}
                    </div>
                    <span className="num text-[13.5px] font-semibold">
                      {etiquetaMonto(i.obligacion, obligacionPorCodigo(i.obligacion.obligacionCodigo)?.permiteMontoEstimado ?? true)}
                    </span>
                    <Badge className={ESTADO_OBLIGACION_BADGE[i.estado]}>
                      {ESTADO_OBLIGACION_LABEL[i.estado]}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => irADetalle(i.obligacion.id)}
                      className="min-h-9.5 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-navy-700"
                    >
                      Ver detalle
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </Card>

        <div className="flex flex-1 flex-col gap-4">
          <Card as="section" padding="lg" aria-labelledby="proximos-titulo">
            <div className="flex items-center gap-1.5">
              <h2 id="proximos-titulo" className="text-[16px] font-semibold">Próximos 30 días</h2>
              <AyudaInfo tema="Próximos 30 días" texto={AYUDA_OBLIGACIONES.proximos30} />
            </div>
            <div className="mt-3">
              <ObligacionesTimeline
                hoy={hoy}
                items={items
                  .filter((i) => i.estado !== 'NO_APLICA')
                  .map((i) => ({
                    id: i.obligacion.id,
                    nombre: i.titulo,
                    vence: i.obligacion.fechaLimite,
                    estado: i.estado as 'VENCIDA' | 'PROXIMA' | 'PENDIENTE' | 'CUMPLIDA',
                    monto: montoConfirmado(i.obligacion) ?? null,
                    href: `/app/obligaciones/${i.obligacion.id}`,
                  }))}
              />
            </div>
          </Card>

          <Card as="section" padding="lg" className="flex flex-1 flex-col">
            <h2 className="text-[16px] font-semibold">Acciones rápidas</h2>
            <div className="mt-3 flex flex-col gap-2">
              <button type="button" onClick={() => cambiarAListaFiltrada('CUMPLIDA')} className="min-h-11 rounded-lg border border-line bg-card px-3.5 text-left text-[13.5px] font-semibold text-ink-900 transition-colors hover:bg-surface">
                Ver historial de cumplidas
              </button>
              <button type="button" onClick={() => cambiarAListaFiltrada('VENCIDA')} className="min-h-11 rounded-lg border border-line bg-card px-3.5 text-left text-[13.5px] font-semibold text-ink-900 transition-colors hover:bg-surface">
                Ver vencidas
              </button>
              <button type="button" onClick={irAMarketplace} className="min-h-11 rounded-lg border border-line bg-card px-3.5 text-left text-[13.5px] font-semibold text-ink-900 transition-colors hover:bg-surface">
                Buscar asesor tributario
              </button>
            </div>
          </Card>
        </div>
      </div>

    </section>
  )
}
