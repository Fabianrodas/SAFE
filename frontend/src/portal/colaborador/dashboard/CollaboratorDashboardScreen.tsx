import { CalendarCheck, CheckCircle2, Inbox, Star } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Badge } from '@/portal/components/Badge'
import { Card } from '@/portal/components/Card'
import { CompanyIdentity } from '@/portal/components/CompanyIdentity'
import { KpiCard } from '@/portal/components/KpiCard'
import { agruparDisponibilidadPorDia } from '@/portal/colaborador/calculo'
import { mapOwnSchedule } from '@/portal/colaborador/perfil/profile-mapping'
import { useOwnCollaboratorProfile } from '@/portal/colaborador/perfil/use-own-collaborator-profile'
import { formatFecha } from '@/portal/obligaciones/formato'
import { RendimientoMensualPanel } from './RendimientoMensualPanel'
import { useOwnCollaboratorDashboard } from './use-own-collaborator-dashboard'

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

export function CollaboratorDashboardScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const ownProfile = useOwnCollaboratorProfile()
  const ownDashboard = useOwnCollaboratorDashboard()
  const summary = ownDashboard.dashboard
  const unavailableValue = ownDashboard.isLoading ? '…' : '—'
  const disponibilidad = agruparDisponibilidadPorDia(
    ownProfile.profile?.horarios_disponibilidad.map(mapOwnSchedule) ?? [],
  )
  const solicitudReciente = summary?.solicitud_reciente ?? null

  const kpis = [
    {
      id: 'pendientes',
      titulo: 'Solicitudes pendientes',
      valor: summary ? String(summary.solicitudes_pendientes) : unavailableValue,
      sub: 'esperando tu respuesta',
      icon: Inbox,
    },
    {
      id: 'citas-mes',
      titulo: 'Citas este mes',
      valor: summary ? String(summary.citas_este_mes) : unavailableValue,
      sub: 'confirmadas o programadas',
      icon: CalendarCheck,
    },
    {
      id: 'completados',
      titulo: 'Servicios completados',
      valor: summary ? String(summary.servicios_completados) : unavailableValue,
      sub: 'histórico',
      icon: CheckCircle2,
    },
    {
      id: 'calificacion',
      titulo: 'Calificación promedio',
      valor: !summary
        ? unavailableValue
        : summary.calificacion_promedio === null
          ? 'Sin reseñas'
          : `${summary.calificacion_promedio.toFixed(1)} / 5`,
      sub: !summary || summary.calificacion_promedio === null
        ? ''
        : `${summary.cantidad_resenas} reseñas`,
      icon: Star,
    },
  ]

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">
          Hola, {user?.nombres.split(' ')[0]}
        </h1>
        <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-700">
          Este es el resumen de tu actividad profesional en SAFE hoy.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
      </div>

      {ownDashboard.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-[13px] text-destructive"
        >
          <span>No se pudo cargar el resumen: {ownDashboard.error}</span>
          <button
            type="button"
            className="min-h-10 rounded-lg border border-current px-3 font-semibold"
            onClick={ownDashboard.reload}
          >
            Reintentar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card as="section" padding="lg" className="xl:col-span-7">
          <h2 className="text-[16px] font-semibold text-ink-900">Disponibilidad</h2>
          <div className="mt-3.5 overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-line-soft text-left text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">
                  <th className="py-2 pr-3">Día</th>
                  <th className="py-2 pr-3">Horario</th>
                  <th className="py-2 pr-3">Modalidad</th>
                  <th className="py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {ownProfile.isLoading ? (
                  <tr><td className="py-3 text-ink-500" colSpan={4}>Cargando disponibilidad…</td></tr>
                ) : ownProfile.error ? (
                  <tr><td className="py-3 text-destructive" colSpan={4}>
                    No se pudo cargar. <button type="button" className="underline" onClick={ownProfile.reload}>Reintentar</button>
                  </td></tr>
                ) : disponibilidad.map((dia) => (
                  <tr key={dia.diaSemana} className="border-b border-line-soft/70 last:border-b-0">
                    <td className="py-2.5 pr-3 font-semibold text-ink-900">{dia.label}</td>
                    <td className="py-2.5 pr-3 text-ink-700">
                      {dia.bloques.length === 0
                        ? '—'
                        : dia.bloques.map((bloque) => `${bloque.horaInicio} - ${bloque.horaFin}`).join(', ')}
                    </td>
                    <td className="py-2.5 pr-3 text-ink-700">
                      {dia.bloques.length === 0
                        ? '—'
                        : Array.from(new Set(dia.bloques.map((bloque) => bloque.modalidad ?? 'AMBAS'))).join(' / ')}
                    </td>
                    <td className="py-2.5">
                      <Badge className={dia.bloques.length > 0
                        ? 'bg-emerald-soft text-emerald-deep'
                        : 'bg-surface text-ink-500'}
                      >
                        {dia.bloques.length > 0 ? 'Disponible' : 'No disponible'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={() => navigate('/app/perfil/editar?seccion=disponibilidad')}
            className="mt-3.5 min-h-11 rounded-lg border border-line bg-card px-4 text-[13px] font-semibold text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
          >
            Administrar disponibilidad
          </button>
        </Card>

        <Card as="section" padding="lg" className="xl:col-span-5">
          <h2 className="text-[16px] font-semibold text-ink-900">Solicitudes nuevas</h2>
          {ownDashboard.isLoading ? (
            <p className="mt-3.5 rounded-lg border border-dashed border-line p-5 text-center text-[13px] text-ink-500">
              Cargando solicitudes…
            </p>
          ) : ownDashboard.error ? (
            <p className="mt-3.5 rounded-lg border border-dashed border-line p-5 text-center text-[13px] text-ink-500">
              Resumen no disponible por el momento.
            </p>
          ) : solicitudReciente === null ? (
            <p className="mt-3.5 rounded-lg border border-dashed border-line p-5 text-center text-[13px] text-ink-500">
              No tienes solicitudes nuevas. Las nuevas solicitudes aparecerán aquí.
            </p>
          ) : (
            <div className="mt-3.5 rounded-xl border border-line/70 bg-surface p-3.5">
              <CompanyIdentity nombre={solicitudReciente.empresa_nombre} />
              <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Servicio solicitado</dt>
                  <dd className="text-ink-900">{solicitudReciente.servicio_nombre ?? 'Servicio por definir'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Fecha solicitada</dt>
                  <dd className="text-ink-900">
                    {solicitudReciente.fecha_preferida
                      ? `${formatFecha(solicitudReciente.fecha_preferida)}${solicitudReciente.hora_preferida ? ` · ${solicitudReciente.hora_preferida.slice(0, 5)}` : ''}`
                      : 'Por coordinar'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Enviada el</dt>
                  <dd className="text-ink-900">
                    {formatRequestDate(solicitudReciente.created_at, ownProfile.profile?.zona_horaria)}
                  </dd>
                </div>
              </dl>
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate('/app/solicitudes')}
            className="mt-3.5 min-h-11 w-full rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
          >
            Revisar solicitudes
          </button>
        </Card>
      </div>

      {ownDashboard.isLoading && (
        <Card as="section" padding="lg">
          <h2 className="text-[16px] font-semibold text-ink-900">Rendimiento del mes</h2>
          <p className="mt-4 text-[13px] text-ink-500">Cargando métricas…</p>
        </Card>
      )}
      {summary && <RendimientoMensualPanel metricas={summary.metricas} />}
    </section>
  )
}
