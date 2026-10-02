import { Button } from '@/components/ui/button'
import { CompanyIdentity } from '@/portal/components/CompanyIdentity'
import { formatFecha } from '@/portal/obligaciones/formato'
import type { CollaboratorRequest } from './request-mapping'

export function SolicitudPendienteCard({
  solicitud,
  onVerDetalle,
  onAceptar,
  onRechazar,
}: {
  solicitud: CollaboratorRequest
  onVerDetalle: () => void
  onAceptar?: () => void
  onRechazar?: () => void
}) {
  return (
    <article className="rounded-xl border border-line/70 bg-surface p-4 hover:border-navy-200 sm:p-5">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <CompanyIdentity nombre={solicitud.empresa.nombre} />
        <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
          Pendiente
        </span>
      </div>

      <div className="mt-4 grid gap-3 rounded-xl border border-line/70 bg-card p-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Servicio solicitado</p>
          <p className="mt-1 break-words text-[16px] font-semibold leading-snug text-ink-900">
            {solicitud.servicio.nombre ?? 'Servicio no encontrado'}
          </p>
        </div>
        <div className="min-w-0 sm:border-l sm:border-line sm:pl-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Fecha y hora</p>
          <p className="num mt-1 text-[16px] font-semibold leading-snug text-ink-900">
            {formatFecha(solicitud.fechaPreferida)} · {solicitud.horaPreferida}
          </p>
        </div>
      </div>

      <p className="mt-3 text-xs text-ink-500">
        Enviada el <time dateTime={solicitud.createdAt}>{formatFecha(solicitud.createdAt.slice(0, 10))}</time>
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-[auto_auto_auto] sm:justify-start">
        <Button variant="outline" size="lg" className="h-11 w-full sm:w-auto" onClick={onVerDetalle}>Ver detalles</Button>
        {onAceptar && (
          <Button size="lg" className="h-11 w-full sm:w-auto" onClick={onAceptar}>
            Aceptar solicitud
          </Button>
        )}
        {onRechazar && (
          <Button
            variant="ghost"
            size="lg"
            className="h-11 w-full text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
            onClick={onRechazar}
          >
            Rechazar solicitud
          </Button>
        )}
      </div>
    </article>
  )
}
