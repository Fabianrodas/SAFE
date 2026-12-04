import { CalendarClock, Check, CircleAlert, Wallet, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatUSD } from '@/portal/financiero/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import type { CollaboratorRequest } from './request-mapping'
import { ESTADO_LABEL, inicialesEmpresa, tonoAvatar } from './estado'

function montoLegible(valor: string): string | null {
  const numero = Number(valor)
  return Number.isFinite(numero) && numero > 0 ? formatUSD(numero) : null
}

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
  const monto = montoLegible(solicitud.montoCotizado)
  return (
    <article className="relative overflow-hidden rounded-xl border border-line bg-surface/40">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-amber-brand" />
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start gap-3.5">
          <span
            aria-hidden="true"
            className={`grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br font-display text-[14px] font-bold text-white shadow-[var(--shadow-card)] ${tonoAvatar(solicitud.empresa.nombre)}`}
          >
            {inicialesEmpresa(solicitud.empresa.nombre)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h3 className="break-words text-[16px] font-semibold leading-snug text-ink-900">
                {solicitud.servicio.nombre ?? 'Servicio no encontrado'}
              </h3>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-brand/15 px-2.5 py-0.5 text-[12px] font-semibold text-amber-deep dark:text-amber-brand">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-brand" />
                {ESTADO_LABEL.ENVIADA}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[13.5px] text-ink-700">{solicitud.empresa.nombre}</p>
            <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[13.5px]">
              <div className="flex items-center gap-1.5">
                <CalendarClock className="size-4 text-ink-500" aria-hidden="true" />
                <dt className="sr-only">Fecha de la cita</dt>
                <dd className="num font-semibold text-ink-900">
                  {formatFecha(solicitud.fechaPreferida)} · {solicitud.horaPreferida}
                </dd>
              </div>
              {monto && (
                <div className="flex items-center gap-1.5">
                  <Wallet className="size-4 text-ink-500" aria-hidden="true" />
                  <dt className="sr-only">Monto</dt>
                  <dd className="num font-semibold text-ink-900">{monto}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>

        {solicitud.conflictoHorario && (
          <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-brand/30 bg-amber-soft p-3 text-[12.5px] leading-5 text-ink-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-deep dark:text-amber-brand" aria-hidden="true" />
            <p>Este horario coincide con otra reserva o cita. Revisa el detalle; si no puedes atenderlo, rechaza la solicitud para procesar la devolución.</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3.5">
          <p className="text-[12.5px] text-ink-500">
            Enviada el <time dateTime={solicitud.createdAt}>{formatFecha(solicitud.createdAt.slice(0, 10))}</time>
          </p>
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <Button variant="outline" className="h-10" onClick={onVerDetalle}>Ver detalles</Button>
            {onRechazar && (
              <Button
                variant="ghost"
                className="h-10 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={onRechazar}
              >
                <X aria-hidden="true" />
                Rechazar solicitud
              </Button>
            )}
            {onAceptar && !solicitud.conflictoHorario && (
              <Button className="h-10" onClick={onAceptar}>
                <Check aria-hidden="true" />
                Aceptar solicitud
              </Button>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
