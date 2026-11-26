import { useState } from 'react'
import { ArrowRight, CalendarCheck, CircleAlert, RefreshCw, Settings2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { CollaboratorRequest } from './request-mapping'
import { SolicitudesPendientesPanel } from './SolicitudesPendientesPanel'
import { ProximasCitasPanel } from './ProximasCitasPanel'
import { HistorialSolicitudes } from './HistorialSolicitudes'
import { DetalleSolicitudPanel } from './DetalleSolicitudPanel'
import { useOwnCollaboratorRequests } from './use-own-collaborator-requests'
import { AceptarSolicitudDialog } from './AceptarSolicitudDialog'
import { RechazarSolicitudDialog } from './RechazarSolicitudDialog'

type ResponseAction = { kind: 'accept' | 'reject'; solicitud: CollaboratorRequest }

function formatCitaCorta(iso: string): string {
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return iso
  const opciones = { timeZone: 'America/Guayaquil' }
  return `${new Intl.DateTimeFormat('es-EC', { ...opciones, weekday: 'short', day: 'numeric', month: 'short' }).format(fecha)} · ${new Intl.DateTimeFormat('es-EC', { ...opciones, hour: '2-digit', minute: '2-digit', hour12: false }).format(fecha)}`
}

/** Franja superior: lo que espera respuesta y la próxima cita, como en "Mis solicitudes" de Empresa. */
function FranjaAtencion({ solicitudes, onAbrir }: { solicitudes: CollaboratorRequest[]; onAbrir: (s: CollaboratorRequest) => void }) {
  const [ahora] = useState(() => Date.now())
  const porResponder = solicitudes.filter((s) => s.estado === 'ENVIADA')
  const proxima = solicitudes
    .filter((s) => s.cita && (s.cita.estado === 'CONFIRMADA' || s.cita.estado === 'PROGRAMADA') && Date.parse(s.cita.fechaInicio) >= ahora)
    .sort((a, b) => Date.parse(a.cita!.fechaInicio) - Date.parse(b.cita!.fechaInicio))[0]
  if (porResponder.length === 0 && !proxima) return null

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*:only-child]:sm:col-span-2">
      {porResponder.length > 0 && (
        <a
          href="#solicitudes-pendientes-titulo"
          className="group flex items-center gap-3 rounded-2xl border border-amber-brand/40 bg-amber-brand/10 px-4 py-3 transition-colors hover:bg-amber-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-brand/50"
        >
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-brand/20 text-amber-deep dark:text-amber-brand">
            <CircleAlert className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-ink-900">
              {porResponder.length === 1 ? '1 solicitud por responder' : `${porResponder.length} solicitudes por responder`}
            </span>
            <span className="block truncate text-[12.5px] text-ink-700">Responder rápido mejora tu tiempo de respuesta.</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-amber-deep transition-transform duration-200 group-hover:translate-x-0.5 dark:text-amber-brand" aria-hidden="true" />
        </a>
      )}
      {proxima?.cita && (
        <button
          type="button"
          onClick={() => onAbrir(proxima)}
          className="group flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-left transition-colors hover:border-navy-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand">
            <CalendarCheck className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-ink-900 first-letter:uppercase">
              Próxima cita · {formatCitaCorta(proxima.cita.fechaInicio)}
            </span>
            <span className="block truncate text-[12.5px] text-ink-700">
              {proxima.servicio.nombre ?? 'Servicio'} con {proxima.empresa.nombre}
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-ink-500 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export function SolicitudesScreen() {
  const navigate = useNavigate()
  const { solicitudId } = useParams<{ solicitudId?: string }>()
  const ownRequests = useOwnCollaboratorRequests()
  const [responseAction, setResponseAction] = useState<ResponseAction | null>(null)
  const [detailRefreshVersion, setDetailRefreshVersion] = useState(0)

  const responseUpdated = () => {
    ownRequests.reload()
    setDetailRefreshVersion((version) => version + 1)
  }

  const abrirDetalle = (solicitud: CollaboratorRequest) => navigate(`/app/solicitudes/${solicitud.id}`)
  const cerrarDetalle = () => navigate('/app/solicitudes')

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Solicitudes y citas</h1>
          <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-700">
            Responde a las empresas, revisa tu agenda y consulta tu historial.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={ownRequests.reload} disabled={ownRequests.isLoading}>
            <RefreshCw aria-hidden="true" /> Actualizar
          </Button>
          <Link
            to="/app/perfil/editar?seccion=disponibilidad"
            className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            <Settings2 className="size-4" aria-hidden="true" />
            Ajustar disponibilidad
          </Link>
        </div>
      </header>

      {ownRequests.isLoading ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando tus solicitudes…</span>
          {[0, 1].map((n) => (
            <div key={n} aria-hidden="true" className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-5">
              <div className="size-11 animate-pulse rounded-xl bg-surface" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-4 w-1/3 animate-pulse rounded bg-surface" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
              </div>
            </div>
          ))}
        </div>
      ) : ownRequests.error ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-line bg-card p-6 text-center">
          <p className="text-sm text-ink-700">{ownRequests.error}</p>
          <Button type="button" variant="outline" size="lg" onClick={ownRequests.reload}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          <FranjaAtencion solicitudes={ownRequests.requests} onAbrir={abrirDetalle} />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-8">
              <SolicitudesPendientesPanel
                solicitudes={ownRequests.requests}
                onVerDetalle={abrirDetalle}
                onAceptar={(solicitud) => setResponseAction({ kind: 'accept', solicitud })}
                onRechazar={(solicitud) => setResponseAction({ kind: 'reject', solicitud })}
              />
            </div>
            <aside aria-label="Agenda de citas" className="flex min-w-0 flex-col gap-4 xl:col-span-4">
              <ProximasCitasPanel solicitudes={ownRequests.requests} />
            </aside>
          </div>

          <HistorialSolicitudes solicitudes={ownRequests.requests} onVerDetalle={abrirDetalle} />
        </>
      )}

      {solicitudId && (
        <DetalleSolicitudPanel
          solicitudId={solicitudId}
          onCerrar={cerrarDetalle}
          onAceptar={(solicitud) => setResponseAction({ kind: 'accept', solicitud })}
          onRechazar={(solicitud) => setResponseAction({ kind: 'reject', solicitud })}
          onCompletada={responseUpdated}
          refreshVersion={detailRefreshVersion}
        />
      )}

      {responseAction?.kind === 'accept' && (
        <AceptarSolicitudDialog
          solicitud={responseAction.solicitud}
          onCerrar={() => setResponseAction(null)}
          onExito={() => setResponseAction(null)}
          onActualizado={responseUpdated}
        />
      )}
      {responseAction?.kind === 'reject' && (
        <RechazarSolicitudDialog
          solicitud={responseAction.solicitud}
          onCerrar={() => setResponseAction(null)}
          onExito={() => setResponseAction(null)}
          onActualizado={responseUpdated}
        />
      )}
    </section>
  )
}
