import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { rejectMyCollaboratorRequest } from '@/api/public'
import { useOverlay } from '@/components/ui/overlay/useOverlay'
import type { CollaboratorRequest } from './request-mapping'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SOLICITUDES } from './ayudas-campos'

const MOTIVO_MIN = 10
const MOTIVO_MAX = 500

export function RechazarSolicitudDialog({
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
  const [motivo, setMotivo] = useState('')
  const [tocado, setTocado] = useState(false)
  const [intentoEnvio, setIntentoEnvio] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submittingRef = useRef(false)

  const { dialogRef, titleRef: dialogTitleRef } = useOverlay<HTMLDivElement>(true, () => {
    if (submittingRef.current) return
    onCerrar()
  })

  const motivoLimpio = motivo.trim()
  const esValido = motivoLimpio.length >= MOTIVO_MIN && motivoLimpio.length <= MOTIVO_MAX
  const mostrarError = (tocado || intentoEnvio) && !esValido

  const confirmar = async () => {
    setIntentoEnvio(true)
    if (!esValido) return
    if (submittingRef.current) return
    submittingRef.current = true
    setIsSubmitting(true)
    setError(null)
    try {
      await rejectMyCollaboratorRequest(solicitud.id, motivoLimpio)
      onActualizado()
      onExito()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo rechazar la solicitud. Intenta nuevamente.')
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
        onMouseDown={isSubmitting ? undefined : onCerrar}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rechazar-solicitud-titulo"
        className="animate-safe-pop-in relative flex max-h-[88vh] w-full max-w-[480px] flex-col overflow-hidden rounded-2xl border border-line/70 bg-card shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-4 sm:px-6">
          <h2
            ref={dialogTitleRef}
            id="rechazar-solicitud-titulo"
            tabIndex={-1}
            className="text-lg font-semibold text-ink-900 outline-none"
          >
            Rechazar solicitud
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            disabled={isSubmitting}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="space-y-4">
            <p className="text-sm text-ink-500">
              Cuéntale a la empresa por qué no puedes atender esta solicitud. El motivo será visible para
              ella.
            </p>
            <div>
              <div className="flex items-center gap-1.5">
                <label htmlFor="rechazar-motivo" className="text-xs font-semibold text-ink-700">
                  Motivo de rechazo <span className="font-normal text-ink-500">(obligatorio)</span>
                </label>
                <AyudaInfo tema="Motivo de rechazo" texto={AYUDA_SOLICITUDES.motivoRechazo} />
              </div>
              <Textarea
                id="rechazar-motivo"
                value={motivo}
                required
                maxLength={MOTIVO_MAX}
                rows={4}
                onChange={(event) => setMotivo(event.target.value)}
                onBlur={() => setTocado(true)}
                aria-invalid={mostrarError}
                aria-describedby={
                  mostrarError ? 'rechazar-motivo-ayuda rechazar-motivo-error' : 'rechazar-motivo-ayuda'
                }
                className={mostrarError ? 'border-destructive focus-visible:border-destructive' : undefined}
                placeholder="Explica brevemente el motivo del rechazo."
              />
              <div className="mt-1 flex items-start justify-between gap-3">
                <p id="rechazar-motivo-ayuda" className="text-[11px] text-ink-500">
                  Mínimo {MOTIVO_MIN} caracteres.
                </p>
                <span className="num shrink-0 text-[11px] text-ink-500">
                  {motivoLimpio.length}/{MOTIVO_MAX}
                </span>
              </div>
              {mostrarError && (
                <p id="rechazar-motivo-error" role="alert" className="mt-2 text-xs text-destructive">
                  {motivoLimpio.length < MOTIVO_MIN
                    ? `Escribe al menos ${MOTIVO_MIN} caracteres.`
                    : `El motivo no puede superar los ${MOTIVO_MAX} caracteres.`}
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </div>

        <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-line/70 bg-card px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
          <Button type="button" variant="outline" size="lg" onClick={onCerrar} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="button" size="lg" onClick={confirmar} disabled={!esValido || isSubmitting}>
            {isSubmitting ? 'Procesando…' : 'Confirmar'}
          </Button>
        </footer>
      </div>
    </div>
  )
}
