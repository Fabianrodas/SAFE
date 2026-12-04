import { CheckCircle2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { acceptMyCollaboratorRequest } from '@/api/public'
import { formatDuracion, formatModalidad } from '@/portal/marketplace/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { CompanyIdentity } from '@/portal/components/CompanyIdentity'
import { useOverlay } from '@/components/ui/overlay/useOverlay'
import type { CollaboratorRequest } from './request-mapping'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SOLICITUDES } from './ayudas-campos'

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-ink-900">{valor}</dd>
    </div>
  )
}

function isSecureMeetingLink(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

export function AceptarSolicitudDialog({
  solicitud,
  onCerrar,
  onExito,
  onActualizado,
}: {
  solicitud: CollaboratorRequest
  onCerrar: () => void
  onExito: () => void
  onActualizado: () => void
}) {
  const [paso, setPaso] = useState<'CONFIRMAR' | 'EXITO'>('CONFIRMAR')
  const [error, setError] = useState<string | null>(null)
  const [meetingLink, setMeetingLink] = useState('')
  const [meetingLocation, setMeetingLocation] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submittingRef = useRef(false)

  const { dialogRef, titleRef: dialogTitleRef } = useOverlay<HTMLDivElement>(true, () => {
    if (submittingRef.current) return
    if (paso === 'CONFIRMAR') onCerrar()
    else onExito()
  })

  useEffect(() => {
    dialogTitleRef.current?.focus()
  }, [paso, dialogTitleRef])

  const servicio = solicitud.servicio

  const confirmar = async () => {
    const cleanMeetingLink = meetingLink.trim()
    if (cleanMeetingLink && !isSecureMeetingLink(cleanMeetingLink)) {
      setError('Ingresa un enlace HTTPS válido, sin usuario ni contraseña.')
      return
    }
    const cleanMeetingLocation = meetingLocation.trim()
    if (servicio.modalidad === 'PRESENCIAL' && !cleanMeetingLocation) {
      setError('Indica el lugar donde se realizará la cita presencial.')
      return
    }
    if (submittingRef.current) return
    submittingRef.current = true
    setIsSubmitting(true)
    setError(null)
    try {
      const details = {
        ...(cleanMeetingLink ? { enlace_reunion: cleanMeetingLink } : {}),
        ...(cleanMeetingLocation ? { ubicacion: cleanMeetingLocation } : {}),
      }
      await acceptMyCollaboratorRequest(
        solicitud.id,
        Object.keys(details).length ? details : undefined,
      )
      onActualizado()
      setPaso('EXITO')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo aceptar la solicitud. Intenta nuevamente.')
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div
        className="animate-safe-fade-in absolute inset-0 bg-navy-900/65 backdrop-blur-sm"
        aria-hidden="true"
        onMouseDown={paso === 'CONFIRMAR' && !isSubmitting ? onCerrar : undefined}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="aceptar-solicitud-titulo"
        className="animate-safe-pop-in relative flex max-h-[88vh] w-full max-w-[480px] flex-col overflow-hidden rounded-2xl border border-line/70 bg-card shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-4 sm:px-6">
          <h2
            ref={dialogTitleRef}
            id="aceptar-solicitud-titulo"
            tabIndex={-1}
            className="text-lg font-semibold text-ink-900 outline-none"
          >
            {paso === 'CONFIRMAR' ? 'Aceptar solicitud' : 'Solicitud aceptada'}
          </h2>
          {paso === 'CONFIRMAR' && (
            <button
              type="button"
              onClick={onCerrar}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {paso === 'CONFIRMAR' ? (
            <div className="space-y-4">
              <p className="text-sm text-ink-500">
                Revisa los datos antes de confirmar. Al aceptar, se liberará el contacto de la empresa y se
                creará una cita confirmada.
              </p>
              <div className="rounded-xl border border-line/70 bg-surface/50 p-4">
                <CompanyIdentity nombre={solicitud.empresa.nombre} />
                <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                  <Campo label="Servicio" valor={servicio.nombre ?? 'Servicio no encontrado'} />
                  <Campo label="Fecha solicitada" valor={formatFecha(solicitud.fechaPreferida)} />
                  <Campo label="Hora solicitada" valor={solicitud.horaPreferida} />
                  <Campo label="Duración" valor={formatDuracion(servicio.duracion_estimada_minutos ?? 0)} />
                  <Campo label="Modalidad" valor={formatModalidad(servicio.modalidad)} />
                </dl>
              </div>
              {servicio.modalidad === 'VIRTUAL' && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="accept-meeting-link" className="block text-sm font-medium text-ink-800">
                      Enlace de reunión (opcional)
                    </label>
                    <AyudaInfo tema="Enlace de reunión" texto={AYUDA_SOLICITUDES.enlaceReunion} />
                  </div>
                  <input
                    id="accept-meeting-link"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    maxLength={2048}
                    value={meetingLink}
                    onChange={(event) => setMeetingLink(event.target.value)}
                    placeholder="https://meet.example/..."
                    className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
                    aria-describedby="accept-meeting-link-help"
                  />
                  <p id="accept-meeting-link-help" className="text-xs leading-5 text-ink-500">
                    La empresa podrá abrir este enlace desde el seguimiento de la cita.
                  </p>
                </div>
              )}
              {servicio.modalidad === 'PRESENCIAL' && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="accept-meeting-location" className="block text-sm font-medium text-ink-800">
                      Lugar de encuentro (obligatorio)
                    </label>
                    <AyudaInfo tema="Lugar de encuentro" texto={AYUDA_SOLICITUDES.lugarEncuentro} />
                  </div>
                  <input
                    id="accept-meeting-location"
                    type="text"
                    autoComplete="street-address"
                    maxLength={500}
                    value={meetingLocation}
                    onChange={(event) => setMeetingLocation(event.target.value)}
                    placeholder="Dirección, oficina o punto de referencia"
                    className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
                    aria-describedby="accept-meeting-location-help"
                  />
                  <p id="accept-meeting-location-help" className="text-xs leading-5 text-ink-500">
                    La empresa verá este lugar cuando confirmes la cita.
                  </p>
                </div>
              )}
              {error && (
                <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <div role="status" aria-live="polite" className="text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-deep" aria-hidden="true" />
              <p className="mt-3 text-base font-semibold text-ink-900">Contacto liberado</p>
              <p className="mt-2 text-sm leading-6 text-ink-500">
                La empresa ya puede ver tus datos de contacto y se creó una cita confirmada.
              </p>
              {meetingLink.trim() && (
                <p className="mt-2 text-sm leading-6 text-ink-500">
                  El enlace de reunión quedó disponible en el seguimiento de la empresa.
                </p>
              )}
              {meetingLocation.trim() && (
                <p className="mt-2 text-sm leading-6 text-ink-500">
                  El lugar de encuentro quedó disponible en el seguimiento de la empresa.
                </p>
              )}
            </div>
          )}
        </div>

        <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-line/70 bg-card px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
          {paso === 'CONFIRMAR' ? (
            <>
              <Button type="button" variant="outline" size="lg" onClick={onCerrar} disabled={isSubmitting}>
                Cancelar
              </Button>
              <Button type="button" size="lg" onClick={confirmar} disabled={isSubmitting}>
                {isSubmitting ? 'Procesando…' : 'Confirmar'}
              </Button>
            </>
          ) : (
            <Button type="button" size="lg" onClick={onExito}>
              Cerrar
            </Button>
          )}
        </footer>
      </div>
    </div>
  )
}
