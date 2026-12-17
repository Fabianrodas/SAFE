import { ArrowRight, CalendarCheck, CalendarDays, CheckCircle2, Eye, Inbox, MessageSquareMore, Settings2, Star } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Card } from '@/portal/components/Card'
import { EstadoInicialColaborador } from '@/portal/components/EstadoInicialColaborador'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { KpiTile } from '@/portal/viz'
import { BarraVista } from '@/portal/vista/BarraVista'
import { deltaConteo, textoRangoDias } from '@/portal/vista/periodos'
import { useVista } from '@/portal/vista/useVista'
import { agruparDisponibilidadPorDia } from '@/portal/colaborador/calculo'
import { mapOwnSchedule } from '@/portal/colaborador/perfil/profile-mapping'
import { useOwnCollaboratorProfile } from '@/portal/colaborador/perfil/use-own-collaborator-profile'
import { formatFecha } from '@/portal/obligaciones/formato'
import { RendimientoMensualPanel } from './RendimientoMensualPanel'
import { useOwnCollaboratorDashboard } from './use-own-collaborator-dashboard'
import { AYUDA_DASHBOARD_COLABORADOR } from './ayudas-campos'
import { MODALIDAD_LEGIBLE } from './formato-metricas'

function formatRequestDate(createdAt: string, timeZone?: string | null): string {
  const timestamp = new Date(createdAt)
  if (Number.isNaN(timestamp.getTime()) || !timeZone) {
    return formatFecha(createdAt.slice(0, 10))
  }

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(timestamp)
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value
    const localDate = `${part('year')}-${part('month')}-${part('day')}`
    return formatFecha(localDate)
  } catch {
    return formatFecha(createdAt.slice(0, 10))
  }
}

const DIA_CORTO: Record<number, string> = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb', 7: 'Dom' }

/** Día ISO de hoy (1 = lunes … 7 = domingo). */
function diaDeHoy(): number {
  const dia = new Date().getDay()
  return dia === 0 ? 7 : dia
}

function iniciales(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}

export function CollaboratorDashboardScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const ownProfile = useOwnCollaboratorProfile()
  const [vista, setVista] = useVista()
  const ownDashboard = useOwnCollaboratorDashboard(vista)
  const summary = ownDashboard.dashboard
  const disponibilidad = agruparDisponibilidadPorDia(
    ownProfile.profile?.horarios_disponibilidad.map(mapOwnSchedule) ?? [],
  )
  const solicitudReciente = summary?.solicitud_reciente ?? null
  const servicios = summary?.metricas.find((m) => m.clave === 'SERVICIOS')
  const hoy = diaDeHoy()
  const modalidades = new Set(disponibilidad.flatMap((d) => d.bloques.map((b) => b.modalidad ?? 'AMBAS')))
  const modalidadUnica = modalidades.size === 1 ? [...modalidades][0]! : null
  const diasConAtencion = disponibilidad.filter((d) => d.bloques.length > 0).length
  const cargando = ownDashboard.isLoading
  const pendientes = summary?.solicitudes_pendientes ?? 0

  if (ownDashboard.sinPerfil || ownProfile.sinPerfil) {
    return (
      <section className="flex flex-col gap-5">
        <header>
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">
            Hola, {user?.nombres.split(' ')[0]}
          </h1>
          <p className="mt-1 max-w-[62ch] text-[15px] leading-relaxed text-ink-700">
            Te damos la bienvenida a SAFE. Así empiezas a recibir solicitudes de empresas.
          </p>
        </header>
        <EstadoInicialColaborador />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">
            Hola, {user?.nombres.split(' ')[0]}
          </h1>
          <p className="mt-1 max-w-[62ch] text-[15px] leading-relaxed text-ink-700">
            Este es el resumen de tu actividad profesional en SAFE hoy.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/app/perfil/vista-previa')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            <Eye className="size-4" aria-hidden="true" />
            Ver mi perfil público
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/solicitudes')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy-600 px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-navy-700"
          >
            <MessageSquareMore className="size-4" aria-hidden="true" />
            Revisar solicitudes
          </button>
        </div>
      </header>

      {pendientes > 0 && (
        <Link
          to="/app/solicitudes"
          className="group flex items-center gap-3 rounded-2xl border border-amber-brand/40 bg-amber-brand/10 px-4 py-3 transition-colors hover:bg-amber-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-brand/50"
        >
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-brand/20 text-amber-deep dark:text-amber-brand">
            <Inbox className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1 text-[14px] text-ink-900">
            <span className="font-semibold">
              {pendientes === 1 ? 'Tienes 1 solicitud esperando tu respuesta.' : `Tienes ${pendientes} solicitudes esperando tu respuesta.`}
            </span>{' '}
            <span className="text-ink-700">Responder rápido mejora tu tiempo de respuesta.</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-amber-deep transition-transform duration-200 group-hover:translate-x-0.5 dark:text-amber-brand" aria-hidden="true" />
        </Link>
      )}

      <BarraVista vista={vista} onCambio={setVista} />

      <div className="stagger-children grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          titulo="Solicitudes pendientes"
          ayudaTema="Solicitudes pendientes"
          ayudaTexto={AYUDA_DASHBOARD_COLABORADOR.pendientes}
          valor={summary?.solicitudes_pendientes ?? null}
          unidad="NUMERO"
          icon={Inbox}
          subtitulo="esperando tu respuesta"
          href="/app/solicitudes"
          cargando={cargando}
        />
        <KpiTile
          titulo="Citas este mes"
          ayudaTema="Citas este mes"
          ayudaTexto={AYUDA_DASHBOARD_COLABORADOR.citas}
          valor={summary?.citas_este_mes ?? null}
          unidad="NUMERO"
          icon={CalendarCheck}
          subtitulo="confirmadas o programadas"
          cargando={cargando}
        />
        <KpiTile
          titulo="Servicios completados"
          ayudaTema="Servicios completados"
          ayudaTexto={AYUDA_DASHBOARD_COLABORADOR.completados}
          valor={summary?.servicios_completados ?? null}
          unidad="NUMERO"
          icon={CheckCircle2}
          subtitulo={servicios && summary ? `${servicios.total_actual} en ${textoRangoDias(summary.desde, summary.hasta)}` : 'histórico'}
          delta={servicios && summary ? deltaConteo(servicios.total_actual, servicios.total_anterior, textoRangoDias(summary.anterior_desde, summary.anterior_hasta)) : null}
          serie={servicios?.serie.map((p) => p.valor)}
          cargando={cargando}
        />
        <KpiTile
          titulo="Calificación promedio"
          ayudaTema="Calificación promedio"
          ayudaTexto={AYUDA_DASHBOARD_COLABORADOR.calificacion}
          valor={summary?.calificacion_promedio ?? null}
          unidad="NUMERO"
          icon={Star}
          subtitulo={
            !summary
              ? undefined
              : summary.calificacion_promedio === null
                ? 'Sin reseñas todavía'
                : `de 5 · ${summary.cantidad_resenas} ${summary.cantidad_resenas === 1 ? 'reseña' : 'reseñas'}`
          }
          href="/app/perfil/resenas"
          cargando={cargando}
        />
      </div>

      {ownDashboard.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/8 p-4 text-[13.5px] text-ink-900"
        >
          <span>No se pudo cargar el resumen: {ownDashboard.error}</span>
          <button
            type="button"
            className="min-h-10 rounded-lg border border-line bg-card px-3 font-semibold text-ink-900"
            onClick={ownDashboard.reload}
          >
            Reintentar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          {cargando ? (
            <Card as="section" padding="lg" className="h-full">
              <h2 className="text-[16px] font-semibold text-ink-900">Rendimiento del mes</h2>
              <div aria-hidden="true" className="mt-4 h-48 animate-pulse rounded-lg bg-surface" />
              <p className="sr-only">Cargando métricas…</p>
            </Card>
          ) : summary ? (
            <RendimientoMensualPanel resumen={summary} />
          ) : (
            <Card as="section" padding="lg" className="h-full">
              <h2 className="text-[16px] font-semibold text-ink-900">Rendimiento del mes</h2>
              <p className="mt-4 text-[13px] text-ink-500">Las métricas aparecerán cuando el resumen esté disponible.</p>
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 xl:col-span-5">
          <Card as="section" padding="lg" aria-labelledby="solicitud-reciente-titulo">
            <div className="flex items-center justify-between gap-2">
              <h2 id="solicitud-reciente-titulo" className="text-[16px] font-semibold text-ink-900">Solicitudes nuevas</h2>
              <Link
                to="/app/solicitudes"
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-surface"
              >
                Ver todas
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
            {cargando ? (
              <div aria-hidden="true" className="mt-3.5 h-28 animate-pulse rounded-xl bg-surface" />
            ) : ownDashboard.error ? (
              <p className="mt-3.5 rounded-lg border border-dashed border-line p-5 text-center text-[13px] text-ink-500">
                Resumen no disponible por el momento.
              </p>
            ) : solicitudReciente === null ? (
              <div className="mt-3.5 flex flex-col items-center rounded-xl border border-dashed border-line px-4 py-6 text-center">
                <span aria-hidden="true" className="mb-2 grid size-10 place-items-center rounded-full bg-surface text-ink-500">
                  <Inbox className="size-5" />
                </span>
                <p className="text-[13.5px] font-semibold text-ink-900">No tienes solicitudes nuevas.</p>
                <p className="mt-0.5 text-[12.5px] text-ink-500">Las nuevas solicitudes aparecerán aquí.</p>
              </div>
            ) : (
              <Link
                to="/app/solicitudes"
                className="card-lift group mt-3.5 block rounded-xl border border-line bg-surface/60 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
              >
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-navy-500 to-navy-700 text-[13px] font-bold text-white"
                  >
                    {iniciales(solicitudReciente.empresa_nombre)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-ink-900">{solicitudReciente.empresa_nombre}</p>
                    <p className="truncate text-[13px] text-ink-700">{solicitudReciente.servicio_nombre ?? 'Servicio por definir'}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-brand/15 px-2 py-0.5 text-[11.5px] font-semibold text-amber-deep dark:text-amber-brand">
                    Por responder
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3 text-[12.5px]">
                  <div>
                    <dt className="text-ink-500">Fecha de la cita</dt>
                    <dd className="mt-0.5 font-semibold text-ink-900">
                      {solicitudReciente.fecha_preferida
                        ? `${formatFecha(solicitudReciente.fecha_preferida)}${solicitudReciente.hora_preferida ? ` · ${solicitudReciente.hora_preferida.slice(0, 5)}` : ''}`
                        : 'Por coordinar'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Enviada el</dt>
                    <dd className="mt-0.5 font-semibold text-ink-900">
                      {formatRequestDate(solicitudReciente.created_at, ownProfile.profile?.zona_horaria)}
                    </dd>
                  </div>
                </dl>
              </Link>
            )}
          </Card>

          <Card as="section" padding="lg" className="flex-1" aria-labelledby="disponibilidad-titulo">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="disponibilidad-titulo" className="flex items-center gap-1.5 text-[16px] font-semibold text-ink-900">
                  <CalendarDays className="size-4.5 text-ink-500" aria-hidden="true" />
                  Disponibilidad
                  <AyudaInfo tema="Disponibilidad" texto={AYUDA_DASHBOARD_COLABORADOR.disponibilidad} />
                </h2>
                {!ownProfile.isLoading && !ownProfile.error && (
                  <p className="mt-0.5 text-[12.5px] text-ink-500">
                    {diasConAtencion === 0
                      ? 'Aún no tienes horarios publicados.'
                      : `Atiendes ${diasConAtencion} ${diasConAtencion === 1 ? 'día' : 'días'} a la semana${modalidadUnica ? ` · ${MODALIDAD_LEGIBLE[modalidadUnica]}` : ''}`}
                  </p>
                )}
              </div>
              {ownProfile.profile && (
                <Link
                  to="/app/perfil/editar?seccion=disponibilidad"
                  aria-label="Administrar disponibilidad"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-surface"
                >
                  <Settings2 className="size-4" aria-hidden="true" />
                  Ajustar
                </Link>
              )}
            </div>
            {ownProfile.isLoading ? (
              <div aria-hidden="true" className="mt-3.5 h-40 animate-pulse rounded-lg bg-surface" />
            ) : ownProfile.error ? (
              <p className="mt-3.5 text-[13px] text-ink-700">
                No se pudo cargar tu disponibilidad.{' '}
                <button type="button" className="font-semibold underline" onClick={ownProfile.reload}>Reintentar</button>
              </p>
            ) : (
              <dl className="mt-3 flex flex-col gap-1">
                {disponibilidad.map((dia) => {
                  const esHoy = dia.diaSemana === hoy
                  return (
                    <div
                      key={dia.diaSemana}
                      className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${esHoy ? 'bg-navy-500/8 ring-1 ring-navy-500/25' : ''}`}
                    >
                      <dt className={`w-12 shrink-0 text-[13px] font-semibold ${dia.bloques.length > 0 ? 'text-ink-900' : 'text-ink-500'}`}>
                        {DIA_CORTO[dia.diaSemana]}
                        {esHoy && <span className="sr-only"> (hoy)</span>}
                      </dt>
                      <dd className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                        {dia.bloques.length === 0 ? (
                          <span className="text-[12.5px] text-ink-500">No atiendes</span>
                        ) : (
                          dia.bloques.map((bloque) => (
                            <span
                              key={`${bloque.horaInicio}-${bloque.horaFin}`}
                              className="num rounded-md bg-emerald-brand/12 px-2 py-0.5 text-[12.5px] font-semibold text-emerald-deep dark:text-emerald-brand"
                            >
                              {bloque.horaInicio} – {bloque.horaFin}
                              {modalidadUnica ? '' : ` · ${MODALIDAD_LEGIBLE[bloque.modalidad ?? 'AMBAS']}`}
                            </span>
                          ))
                        )}
                      </dd>
                      {esHoy && <span aria-hidden="true" className="text-[11px] font-bold uppercase text-navy-600">Hoy</span>}
                    </div>
                  )
                })}
              </dl>
            )}
          </Card>
        </div>
      </div>
    </section>
  )
}
