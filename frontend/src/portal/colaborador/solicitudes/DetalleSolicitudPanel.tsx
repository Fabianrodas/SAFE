import { useAppointmentCompletion } from './use-appointment-completion'
import { useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { completeMyCollaboratorRequest } from '@/api/public'
import { formatUSD } from '@/portal/financiero/formato'
import { formatDuracion, formatModalidad } from '@/portal/marketplace/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { CompanyIdentity } from '@/portal/components/CompanyIdentity'
import { Badge } from '@/portal/components/Badge'
import { TONE_BADGE_CLASSES } from '@/portal/tone'
import { useOverlay } from '@/components/ui/overlay/useOverlay'
import { ESTADO_LABEL, ESTADO_TONO } from './estado'
import { useOwnCollaboratorRequest } from './use-own-collaborator-requests'
import type { CollaboratorRequest } from './request-mapping'

const FALLBACK_CONTACTO = 'Contacto disponible — SAFE liberó los datos de esta empresa.'

function Fila({ label, valor, multilinea = false }: { label: string; valor: string; multilinea?: boolean }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</dt>
      <dd className={`mt-0.5 text-sm text-ink-900 ${multilinea ? 'whitespace-pre-wrap leading-6' : ''}`}>{valor}</dd>
    </div>
  )
}

function isSafeMeetingUrl(value: string | null): value is string {
  if (!value) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

export function DetalleSolicitudPanel({
  solicitudId,
  onCerrar,
  onAceptar,
  onRechazar,
  onCompletada,
  refreshVersion = 0,
}: {
  solicitudId: string
  onCerrar: () => void
  onAceptar?: (solicitud: CollaboratorRequest) => void
  onRechazar?: (solicitud: CollaboratorRequest) => void
  onCompletada?: () => void
  refreshVersion?: number
}) {
  const detail = useOwnCollaboratorRequest(solicitudId, refreshVersion)
  const solicitud = detail.request
  const contacto = solicitud?.empresa.contacto
  const [confirmarFinalizacion, setConfirmarFinalizacion] = useState(false)
  const [finalizando, setFinalizando] = useState(false)
  const [errorFinalizacion, setErrorFinalizacion] = useState<string | null>(null)

  const { dialogRef, titleRef: dialogTitleRef } = useOverlay<HTMLDivElement>(true, onCerrar)

  const mostrarContacto = contacto !== null && contacto !== undefined
  const correoEmpresa = contacto?.correo ?? ''
  const telefonoEmpresa = contacto?.telefono ?? ''
  // Sin ningún dato concreto, la nota de liberación se muestra una sola vez a nivel de
  // sección en lugar de repetirse como valor de cada campo.
  const sinDatosContacto = !correoEmpresa && !telefonoEmpresa
  const mostrarAcciones = solicitud?.estado === 'ENVIADA' && (Boolean(onAceptar) || Boolean(onRechazar))
  const citaTerminada = useAppointmentCompletion(
    solicitud?.cita?.estado === 'CONFIRMADA' ? solicitud.cita.fechaFin : null,
  )
  const puedeFinalizar = solicitud?.estado === 'CONTACTO_LIBERADO' && citaTerminada

  const finalizarServicio = async () => {
    if (!solicitud) return
    setFinalizando(true)
    setErrorFinalizacion(null)
    try {
      await completeMyCollaboratorRequest(solicitud.id)
      setConfirmarFinalizacion(false)
      onCompletada?.()
    } catch (cause) {
      setErrorFinalizacion(cause instanceof Error ? cause.message : 'No se pudo finalizar el servicio.')
    } finally {
      setFinalizando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div
        className="animate-safe-fade-in absolute inset-0 bg-navy-900/65 backdrop-blur-sm"
        aria-hidden="true"
        onMouseDown={onCerrar}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detalle-solicitud-titulo"
        className="animate-safe-pop-in relative flex max-h-[88vh] w-full max-w-[600px] flex-col overflow-hidden rounded-2xl border border-line/70 bg-card shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-4 sm:px-6">
          <h2
            ref={dialogTitleRef}
            id="detalle-solicitud-titulo"
            tabIndex={-1}
            className="text-lg font-semibold text-ink-900 outline-none"
          >
            {solicitud ? `Solicitud de ${solicitud.empresa.nombre}` : 'Detalle de solicitud'}
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            aria-label="Cerrar detalle de solicitud"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {detail.isLoading ? (
            <p role="status" className="p-6 text-center text-[13px] text-ink-500">
              Cargando detalle de la solicitud…
            </p>
          ) : detail.error ? (
            <div role="alert" className="flex flex-col items-center gap-3 p-6 text-center">
              <p className="text-[13px] text-ink-500">{detail.error}</p>
              <Button type="button" variant="outline" size="lg" onClick={detail.reload}>
                Reintentar
              </Button>
            </div>
          ) : !solicitud ? (
            <div role="alert" className="p-6 text-center text-[13px] text-ink-500">
              No encontramos esa solicitud, o no te pertenece.
            </div>
          ) : (
            <div className="space-y-5">
              <section aria-labelledby="detalle-empresa-titulo">
                <h3
                  id="detalle-empresa-titulo"
                  className="text-[11px] font-semibold uppercase tracking-wide text-ink-500"
                >
                  Empresa solicitante
                </h3>
                <div className="mt-2 rounded-xl border border-line/70 bg-surface/50 p-4">
                  <CompanyIdentity nombre={solicitud.empresa.nombre} />
                </div>
              </section>

              <section aria-labelledby="detalle-datos-titulo">
                <h3
                  id="detalle-datos-titulo"
                  className="text-[11px] font-semibold uppercase tracking-wide text-ink-500"
                >
                  Solicitud
                </h3>
                <dl className="mt-2 divide-y divide-line/70 overflow-hidden rounded-xl border border-line/70 bg-surface/50">
                  <Fila label="Servicio solicitado" valor={solicitud.servicio.nombre ?? 'Servicio no encontrado'} />
                  <Fila label="Descripción de la solicitud" valor={solicitud.descripcion} multilinea />
                  <Fila label="Fecha enviada" valor={formatFecha(solicitud.createdAt.slice(0, 10))} />
                  <Fila label="Fecha preferida" valor={formatFecha(solicitud.fechaPreferida)} />
                  <Fila label="Hora preferida" valor={solicitud.horaPreferida} />
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Estado</dt>
                    <dd>
                      <Badge className={TONE_BADGE_CLASSES[ESTADO_TONO[solicitud.estado]]}>
                        {ESTADO_LABEL[solicitud.estado]}
                      </Badge>
                    </dd>
                  </div>
                  {solicitud.fechaRespuesta && (
                    <Fila label="Fecha de respuesta" valor={formatFecha(solicitud.fechaRespuesta.slice(0, 10))} />
                  )}
                  {solicitud.estado === 'RECHAZADA' && solicitud.motivoRechazo && (
                    <Fila label="Motivo de rechazo" valor={solicitud.motivoRechazo} multilinea />
                  )}
                  {solicitud.contactoLiberadoAt && (
                    <Fila
                      label="Fecha de liberación del contacto"
                      valor={formatFecha(solicitud.contactoLiberadoAt.slice(0, 10))}
                    />
                  )}
                </dl>
              </section>

              {solicitud.servicio.nombre && (
                <section aria-labelledby="detalle-servicio-titulo">
                  <h3
                    id="detalle-servicio-titulo"
                    className="text-[11px] font-semibold uppercase tracking-wide text-ink-500"
                  >
                    Servicio
                  </h3>
                  <dl className="mt-2 divide-y divide-line/70 overflow-hidden rounded-xl border border-line/70 bg-surface/50">
                    <Fila label="Nombre" valor={solicitud.servicio.nombre} />
                    <Fila label="Descripción" valor={solicitud.servicio.descripcion ?? ''} multilinea />
                    <Fila
                      label="Duración estimada"
                      valor={
                        solicitud.servicio.duracion_estimada_minutos === null
                          ? '—'
                          : formatDuracion(solicitud.servicio.duracion_estimada_minutos)
                      }
                    />
                    <Fila
                      label="Modalidad"
                      valor={formatModalidad(solicitud.servicio.modalidad)}
                    />
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                        Monto cotizado
                      </dt>
                      <dd className="num text-sm font-semibold text-ink-900">
                        {formatUSD(Number(solicitud.montoCotizado))}
                      </dd>
                    </div>
                    <Fila label="Moneda" valor="USD" />
                  </dl>
                  {solicitud.estado === 'ENVIADA' && (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-soft px-3 py-1.5 text-xs font-medium text-emerald-deep">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Pago verificado por SAFE
                    </p>
                  )}
                </section>
              )}

              {solicitud.cita && (
                <section aria-labelledby="detalle-cita-titulo">
                  <h3
                    id="detalle-cita-titulo"
                    className="text-[11px] font-semibold uppercase tracking-wide text-ink-500"
                  >
                    Cita confirmada
                  </h3>
                  <dl className="mt-2 divide-y divide-line/70 overflow-hidden rounded-xl border border-line/70 bg-surface/50">
                    <Fila label="Fecha de la cita" valor={formatFecha(solicitud.fechaPreferida)} />
                    <Fila label="Hora de la cita" valor={solicitud.horaPreferida} />
                    <Fila label="Modalidad de la cita" valor={formatModalidad(solicitud.cita.modalidad)} />
                    <Fila
                      label="Estado de la cita"
                      valor={solicitud.cita.estado === 'CONFIRMADA' ? 'Confirmada' : solicitud.cita.estado}
                    />
                    {solicitud.cita.ubicacion && (
                      <Fila label="Ubicación" valor={solicitud.cita.ubicacion} multilinea />
                    )}
                    {isSafeMeetingUrl(solicitud.cita.enlaceReunion) && (
                      <div className="px-4 py-3">
                        <a
                          className="text-sm font-semibold text-navy-700 underline underline-offset-2"
                          href={solicitud.cita.enlaceReunion}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Abrir enlace de reunión
                        </a>
                      </div>
                    )}
                  </dl>
                  {puedeFinalizar && (
                    <div className="mt-3 rounded-xl border border-line/70 bg-surface/50 p-4">
                      {confirmarFinalizacion ? (
                        <div className="space-y-3">
                          <p className="text-sm leading-6 text-ink-700">
                            Confirma que el servicio se realizó. La empresa podrá dejar una reseña después de esta acción.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" size="lg" disabled={finalizando} onClick={finalizarServicio}>
                              {finalizando ? 'Guardando…' : 'Confirmar finalización'}
                            </Button>
                            <Button type="button" variant="outline" size="lg" disabled={finalizando} onClick={() => setConfirmarFinalizacion(false)}>
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button type="button" variant="outline" size="lg" onClick={() => setConfirmarFinalizacion(true)}>
                          Marcar servicio como completado
                        </Button>
                      )}
                      {errorFinalizacion && <p role="alert" className="mt-2 text-sm text-red-700">{errorFinalizacion}</p>}
                    </div>
                  )}
                </section>
              )}

              {mostrarContacto && (
                <section aria-labelledby="detalle-contacto-titulo">
                  <h3
                    id="detalle-contacto-titulo"
                    className="text-[11px] font-semibold uppercase tracking-wide text-ink-500"
                  >
                    Contacto liberado
                  </h3>
                  {sinDatosContacto ? (
                    <p className="mt-2 rounded-xl border border-line/70 bg-surface/50 px-4 py-3 text-sm leading-6 text-ink-900">
                      {FALLBACK_CONTACTO}
                    </p>
                  ) : (
                    <dl className="mt-2 divide-y divide-line/70 overflow-hidden rounded-xl border border-line/70 bg-surface/50">
                      <Fila label="Correo empresarial" valor={correoEmpresa || FALLBACK_CONTACTO} />
                      <Fila label="Teléfono empresarial" valor={telefonoEmpresa || FALLBACK_CONTACTO} />
                    </dl>
                  )}
                </section>
              )}
            </div>
          )}
        </div>

        {mostrarAcciones && (
          <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-line/70 bg-card px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
            {onRechazar && (
              <Button type="button" variant="destructive" size="lg" onClick={() => onRechazar?.(solicitud!)}>
                Rechazar solicitud
              </Button>
            )}
            {onAceptar && (
              <Button type="button" size="lg" onClick={() => onAceptar?.(solicitud!)}>
                Aceptar solicitud
              </Button>
            )}
          </footer>
        )}
      </div>
    </div>
  )
}
