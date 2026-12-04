import { useState } from 'react'
import { CalendarClock, RotateCcw, XCircle } from 'lucide-react'
import {
  cancelMarketplaceRequest,
  cancelMyCollaboratorAppointment,
  proposeMarketplaceReschedule,
  proposeMyCollaboratorReschedule,
  respondMarketplaceReschedule,
  respondMyCollaboratorReschedule,
  withdrawMarketplaceReschedule,
  withdrawMyCollaboratorReschedule,
  type MarketplaceRescheduleProposalDto,
} from '@/api/public'
import { Button } from '@/components/ui/button'
import { useOverlay } from '@/components/ui/overlay/useOverlay'

type Party = 'EMPRESA' | 'COLABORADOR'
type Mode = 'cancel-request' | 'cancel-appointment' | 'propose' | 'decline'
type Appointment = {
  fecha_inicio: string
  fecha_fin: string
  zona_horaria: string
  estado: 'PROGRAMADA' | 'CONFIRMADA' | 'COMPLETADA' | 'CANCELADA'
  reprogramacion_pendiente: MarketplaceRescheduleProposalDto | null
}

export function MarketplaceCitaActions({
  party,
  requestId,
  requestState,
  cita,
  responseDeadline,
  cancellationReason,
  onUpdated,
}: {
  party: Party
  requestId: string
  requestState: string
  cita: Appointment | null
  responseDeadline?: string | null
  cancellationReason?: string | null
  onUpdated: () => void
}) {
  const [mode, setMode] = useState<Mode | null>(null)
  const [reason, setReason] = useState('')
  const [localDateTime, setLocalDateTime] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ahora] = useState(() => Date.now())
  const { dialogRef, titleRef } = useOverlay(Boolean(mode), () => {
    if (!busy) setMode(null)
  })
  const proposal = cita?.reprogramacion_pendiente ?? null
  const citaFutura = cita?.estado === 'CONFIRMADA'
    && Number.isFinite(Date.parse(cita.fecha_inicio))
    && Date.parse(cita.fecha_inicio) > ahora
  const puedeCancelarSolicitud = party === 'EMPRESA'
    && (requestState === 'PENDIENTE_PAGO' || requestState === 'ENVIADA')
  const puedeGestionarCita = requestState === 'CONTACTO_LIBERADO' && citaFutura

  const mostrarFecha = (value: string, zone: string) => {
    try {
      return new Intl.DateTimeFormat('es-EC', {
        timeZone: zone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(value))
    } catch {
      return value
    }
  }

  const abrir = (nextMode: Mode) => {
    setReason('')
    setError('')
    setMode(nextMode)
  }

  const ejecutar = async () => {
    if (busy || !mode) return
    if (reason.trim().length < 10) {
      setError('Escribe un motivo de al menos 10 caracteres.')
      return
    }
    if (mode === 'propose' && !localDateTime) {
      setError('Elige la nueva fecha y hora.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (mode === 'cancel-request') {
        await cancelMarketplaceRequest(requestId, reason.trim())
      } else if (mode === 'cancel-appointment') {
        if (party === 'EMPRESA') await cancelMarketplaceRequest(requestId, reason.trim())
        else await cancelMyCollaboratorAppointment(requestId, reason.trim())
      } else if (mode === 'propose') {
        const payload = { fecha_local: localDateTime, motivo: reason.trim() }
        if (party === 'EMPRESA') await proposeMarketplaceReschedule(requestId, payload)
        else await proposeMyCollaboratorReschedule(requestId, payload)
      } else if (proposal) {
        const payload = { aceptar: false, motivo: reason.trim() }
        if (party === 'EMPRESA') {
          await respondMarketplaceReschedule(requestId, proposal.id, payload)
        } else {
          await respondMyCollaboratorReschedule(requestId, proposal.id, payload)
        }
      }
      setMode(null)
      onUpdated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar el cambio. Intenta otra vez.')
    } finally {
      setBusy(false)
    }
  }

  const responder = async (aceptar: boolean) => {
    if (!proposal || busy) return
    setBusy(true)
    setError('')
    try {
      const payload = aceptar ? { aceptar: true } : { aceptar: false, motivo: 'No puedo atender en ese horario.' }
      if (party === 'EMPRESA') await respondMarketplaceReschedule(requestId, proposal.id, payload)
      else await respondMyCollaboratorReschedule(requestId, proposal.id, payload)
      onUpdated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos responder a la propuesta.')
    } finally {
      setBusy(false)
    }
  }

  const retirar = async () => {
    if (!proposal || busy) return
    setBusy(true)
    setError('')
    try {
      if (party === 'EMPRESA') await withdrawMarketplaceReschedule(requestId, proposal.id)
      else await withdrawMyCollaboratorReschedule(requestId, proposal.id)
      onUpdated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos retirar la propuesta.')
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'cancel-request'
    ? 'Cancelar solicitud'
    : mode === 'cancel-appointment'
      ? 'Cancelar cita'
      : mode === 'propose'
        ? 'Proponer otro horario'
        : 'No aceptar el nuevo horario'

  return (
    <section className="space-y-3" aria-label="Cambios y cancelaciones de la cita">
      {responseDeadline && requestState === 'ENVIADA' && (
        <p className="rounded-lg border border-amber-brand/25 bg-amber-soft px-3 py-2 text-[13px] leading-5 text-ink-700">
          {party === 'COLABORADOR' ? 'Responde antes del ' : 'El profesional tiene hasta el '}
          {mostrarFecha(responseDeadline, cita?.zona_horaria ?? 'America/Guayaquil')}.
          {' '}Si no hay respuesta a tiempo, la solicitud se cerrará automáticamente y, si corresponde, se devolverá el pago.
        </p>
      )}

      {requestState === 'CADUCADA' && (
        <p role="status" className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-5 text-ink-600">
          Esta solicitud venció y el horario quedó libre. Si hubo un pago aprobado, la devolución quedó registrada.
        </p>
      )}

      {requestState === 'CANCELADA' && (
        <p role="status" className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-5 text-ink-600">
          Solicitud o cita cancelada{cancellationReason ? `: ${cancellationReason}` : '.'}
        </p>
      )}

      {proposal && cita && (
        <div className="rounded-lg border border-navy-500/20 bg-navy-50/70 p-3 dark:bg-navy-900/25">
          <div className="flex items-start gap-2">
            <CalendarClock className="mt-0.5 size-4 shrink-0 text-navy-600 dark:text-navy-300" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-ink-900">
                {proposal.propuesta_por_mi ? 'Tu propuesta de cambio' : 'Propuesta de nuevo horario'}
              </p>
              <p className="mt-1 text-[13px] text-ink-700">
                {mostrarFecha(proposal.fecha_inicio, proposal.zona_horaria)} · {proposal.zona_horaria}
              </p>
              <p className="mt-1 text-[13px] leading-5 text-ink-600">{proposal.motivo}</p>
            </div>
          </div>
          {proposal.propuesta_por_mi ? (
            <Button type="button" variant="outline" size="sm" className="mt-3" disabled={busy} onClick={() => void retirar()}>
              <RotateCcw aria-hidden="true" /> Retirar propuesta
            </Button>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => void responder(true)}>
                Aceptar horario
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => abrir('decline')}>
                No aceptar
              </Button>
            </div>
          )}
        </div>
      )}

      {puedeGestionarCita && !proposal && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => abrir('propose')}>
            <CalendarClock aria-hidden="true" /> Proponer otro horario
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => abrir('cancel-appointment')}>
            <XCircle aria-hidden="true" /> Cancelar cita
          </Button>
        </div>
      )}

      {puedeCancelarSolicitud && (
        <Button type="button" variant="outline" size="sm" onClick={() => abrir('cancel-request')}>
          <XCircle aria-hidden="true" /> Cancelar solicitud
        </Button>
      )}

      {error && !mode && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {mode && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <button type="button" className="absolute inset-0 bg-navy-950/65 backdrop-blur-sm" aria-label="Cerrar" onClick={() => !busy && setMode(null)} />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="marketplace-lifecycle-title"
            className="relative w-full max-w-lg space-y-4 rounded-2xl border border-line bg-card p-5 shadow-[var(--shadow-float)]"
          >
            <h2 ref={titleRef} id="marketplace-lifecycle-title" tabIndex={-1} className="text-lg font-bold text-ink-900 outline-none">
              {title}
            </h2>
            {mode === 'cancel-request' && (
              <p className="text-sm leading-6 text-ink-600">
                El horario quedará libre. Si el pago se confirma después de cancelar, también se registrará su devolución.
              </p>
            )}
            {mode === 'cancel-appointment' && (
              <p className="text-sm leading-6 text-ink-600">
                {party === 'EMPRESA'
                  ? 'El contacto del profesional ya fue liberado. Por eso, cancelar esta cita no devuelve el importe de acceso al contacto.'
                  : 'La empresa ya recibió tus datos de contacto y el pago por ese acceso no se devolverá al cancelar la cita.'}
              </p>
            )}
            {mode === 'propose' && cita && (
              <>
                <p className="text-sm leading-6 text-ink-600">
                  La cita mantiene su horario actual hasta que la otra parte acepte. Ingresa el nuevo horario en {cita.zona_horaria}.
                </p>
                <label htmlFor="marketplace-reschedule-time" className="block text-sm font-medium text-ink-700">Nueva fecha y hora</label>
                <input
                  id="marketplace-reschedule-time"
                  type="datetime-local"
                  value={localDateTime}
                  onChange={(event) => setLocalDateTime(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink-900"
                />
              </>
            )}
            <label htmlFor="marketplace-lifecycle-reason" className="block text-sm font-medium text-ink-700">
              {mode === 'propose' ? 'Motivo del cambio' : mode.startsWith('cancel') ? 'Motivo' : 'Por qué no aceptas'}
            </label>
            <textarea
              id="marketplace-lifecycle-reason"
              value={reason}
              maxLength={500}
              minLength={10}
              onChange={(event) => setReason(event.target.value)}
              className="min-h-24 w-full rounded-lg border border-line bg-card p-3 text-sm text-ink-900"
              placeholder="Escribe al menos 10 caracteres"
            />
            <p className="text-right text-xs text-ink-500">{reason.trim().length}/500</p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setMode(null)}>Volver</Button>
              <Button type="button" variant={mode.startsWith('cancel') ? 'destructive' : 'default'} disabled={busy} onClick={() => void ejecutar()}>
                {busy ? 'Guardando…' : mode.startsWith('cancel') ? 'Confirmar cancelación' : mode === 'propose' ? 'Enviar propuesta' : 'Enviar respuesta'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
