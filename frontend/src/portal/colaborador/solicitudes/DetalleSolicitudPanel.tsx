import { useAppointmentCompletion } from './use-appointment-completion'
import { useState, type ReactNode } from 'react'
import {
  Ban,
  Briefcase,
  CalendarClock,
  Check,
  CircleAlert,
  FileText,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  UserRoundCheck,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { completeMyCollaboratorRequest } from '@/api/public'
import { formatUSD } from '@/portal/financiero/formato'
import { formatDuracion, formatModalidad } from '@/portal/marketplace/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { useOverlay } from '@/components/ui/overlay/useOverlay'
import { MarketplaceCitaActions } from '@/portal/components/MarketplaceCitaActions'
import { ESTADO_LABEL, ESTADO_PILL, ESTADO_PUNTO, ESTADO_TONO, inicialesEmpresa, tonoAvatar } from './estado'
import { useOwnCollaboratorRequest } from './use-own-collaborator-requests'
import type { CollaboratorRequest } from './request-mapping'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SOLICITUDES } from './ayudas-campos'

const FALLBACK_CONTACTO = 'Contacto disponible — SAFE liberó los datos de esta empresa.'

/** Fila etiqueta–valor en línea, para los datos cortos de cada bloque. */
function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-[13px] text-ink-500">{label}</dt>
      <dd className="text-right text-[13.5px] font-semibold text-ink-900">{children}</dd>
    </div>
  )
}

function Bloque({ id, titulo, icono: Icono, children, tono = 'neutro' }: {
  id: string
  titulo: string
  icono: LucideIcon
  children: ReactNode
  tono?: 'neutro' | 'positivo' | 'critico'
}) {
  const estilo = tono === 'positivo'
    ? 'border-emerald-brand/35 bg-emerald-brand/6'
    : tono === 'critico'
      ? 'border-destructive/35 bg-destructive/6'
      : 'border-line bg-card'
  return (
    <section aria-labelledby={id} className={`rounded-xl border p-4 ${estilo}`}>
      <h3 id={id} className="flex items-center gap-2 text-[14px] font-semibold text-ink-900">
        <Icono className="size-4 text-ink-500" aria-hidden="true" />
        {titulo}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  )
}

/** Recorrido desde el lado del colaborador. */
const PASOS = ['Recibida', 'Respondida', 'Cita', 'Completada'] as const

function pasoActual(estado: CollaboratorRequest['estado']): number {
  switch (estado) {
    case 'ENVIADA':
      return 0
    case 'ACEPTADA':
      return 1
    case 'CONTACTO_LIBERADO':
      return 2
    case 'FINALIZADA':
      return 4
    default:
      return 0
  }
}

function Recorrido({ estado }: { estado: CollaboratorRequest['estado'] }) {
  if (estado === 'RECHAZADA') return null
  const actual = pasoActual(estado)
  return (
    <ol aria-label="Progreso de la solicitud" className="grid grid-cols-4 gap-1.5">
      {PASOS.map((paso, i) => {
        const hecho = i < actual
        const enCurso = i === actual
        return (
          <li key={paso} aria-current={enCurso ? 'step' : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span aria-hidden="true" className={`h-1.5 rounded-full ${hecho ? 'bg-emerald-brand' : enCurso ? 'bg-navy-500' : 'bg-line'}`} />
            <span className={`flex items-center gap-0.5 truncate text-[10.5px] font-semibold sm:gap-1 sm:text-[11.5px] ${hecho ? 'text-emerald-deep dark:text-emerald-brand' : enCurso ? 'text-ink-900' : 'text-ink-500'}`}>
              {hecho && <Check className="size-3 shrink-0" aria-hidden="true" />}
              <span className="truncate">{paso}</span>
              <span className="sr-only">{hecho ? ' (completado)' : enCurso ? ' (en curso)' : ' (pendiente)'}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function formatCitaLarga(iso: string, zonaHoraria: string): string {
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return iso
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: zonaHoraria,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fecha)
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
  // Cita, contacto o rechazo llenan la columna derecha; sin ellos, el servicio pasa ahí para equilibrar.
  const hayDatosLaterales = Boolean(solicitud?.cita) || contacto != null || solicitud?.estado === 'RECHAZADA'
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
        className="animate-safe-pop-in relative flex max-h-[90vh] w-full max-w-[880px] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-[var(--shadow-float)]"
      >
        <header className="flex flex-col gap-4 border-b border-line px-4 py-4 sm:px-6">
          <div className="flex items-start gap-3.5">
            {solicitud && (
              <span
                aria-hidden="true"
                className={`grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br font-display text-[14px] font-bold text-white ${tonoAvatar(solicitud.empresa.nombre)}`}
              >
                {inicialesEmpresa(solicitud.empresa.nombre)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h2
                ref={dialogTitleRef}
                id="detalle-solicitud-titulo"
                tabIndex={-1}
                className="text-[18px] font-bold leading-tight text-ink-900 outline-none"
              >
                {solicitud ? `Solicitud de ${solicitud.empresa.nombre}` : 'Detalle de solicitud'}
              </h2>
              {solicitud && (
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-700">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${ESTADO_PILL[ESTADO_TONO[solicitud.estado]]}`}>
                    <span aria-hidden="true" className={`size-1.5 rounded-full ${ESTADO_PUNTO[ESTADO_TONO[solicitud.estado]]}`} />
                    {ESTADO_LABEL[solicitud.estado]}
                  </span>
                  <span>Enviada el {formatFecha(solicitud.createdAt.slice(0, 10))}</span>
                  {solicitud.fechaRespuesta && (
                    <span>· Respondida el {formatFecha(solicitud.fechaRespuesta.slice(0, 10))}</span>
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onCerrar}
              className="grid size-10 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
              aria-label="Cerrar detalle de solicitud"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          {solicitud && solicitud.estado !== 'RECHAZADA' && (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><Recorrido estado={solicitud.estado} /></div>
              <AyudaInfo tema="Recorrido de la solicitud" texto={AYUDA_SOLICITUDES.recorrido} />
            </div>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto bg-surface/40 px-4 py-5 sm:px-6">
          {detail.isLoading ? (
            <p role="status" className="p-6 text-center text-[13px] text-ink-500">
              Cargando detalle de la solicitud…
            </p>
          ) : detail.error ? (
            <div role="alert" className="flex flex-col items-center gap-3 p-6 text-center">
              <p className="text-[13px] text-ink-700">{detail.error}</p>
              <Button type="button" variant="outline" size="lg" onClick={detail.reload}>
                Reintentar
              </Button>
            </div>
          ) : !solicitud ? (
            <div role="alert" className="p-6 text-center text-[13px] text-ink-700">
              No encontramos esa solicitud, o no te pertenece.
            </div>
          ) : (
            <div className="space-y-4">
              {solicitud.conflictoHorario && (
                <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-brand/30 bg-amber-soft p-4 text-[13px] leading-6 text-ink-700">
                  <CircleAlert className="mt-1 size-4 shrink-0 text-amber-deep dark:text-amber-brand" aria-hidden="true" />
                  <p>Este horario coincide con otra reserva o cita confirmada y todavía no se puede aceptar. Si no puedes ofrecer otro horario, rechaza esta solicitud para procesar la devolución del pago.</p>
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-4 [&>*:last-child]:flex-1">
                <section aria-labelledby="detalle-datos-titulo" className="rounded-xl border border-line bg-card p-4">
                  <h3 id="detalle-datos-titulo" className="sr-only">Solicitud</h3>
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">Servicio solicitado</p>
                  <p className="mt-1 break-words text-[17px] font-bold leading-snug text-ink-900">
                    {solicitud.servicio.nombre ?? 'Servicio no encontrado'}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-surface p-3">
                      <p className="text-[12px] text-ink-500">Fecha pedida</p>
                      <p className="num mt-0.5 text-[15px] font-bold text-ink-900">{formatFecha(solicitud.fechaPreferida)}</p>
                      <p className="num text-[13px] font-semibold text-ink-700">{solicitud.horaPreferida}</p>
                    </div>
                    <div className="rounded-lg bg-surface p-3">
                      <p className="flex items-center gap-1 text-[12px] text-ink-500">Monto cotizado<AyudaInfo tema="Monto cotizado" texto={AYUDA_SOLICITUDES.monto} /></p>
                      <p className="num mt-0.5 text-[15px] font-bold text-ink-900">{formatUSD(Number(solicitud.montoCotizado))}</p>
                      <p className="text-[13px] font-semibold text-ink-700">USD</p>
                    </div>
                  </div>
                  {solicitud.estado === 'ENVIADA' && (
                    <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-brand/12 px-3 py-1.5 text-[12.5px] font-semibold text-emerald-deep dark:text-emerald-brand">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Pago verificado por SAFE
                      <AyudaInfo tema="Pago verificado" texto={AYUDA_SOLICITUDES.pagoVerificado} />
                    </p>
                  )}
                </section>

                {solicitud.servicio.nombre && hayDatosLaterales && (
                  <Bloque id="detalle-servicio-titulo" titulo="Tu servicio" icono={Briefcase}>
                    {solicitud.servicio.descripcion && (
                      <p className="mb-1 text-[13px] leading-6 text-ink-700">{solicitud.servicio.descripcion}</p>
                    )}
                    <dl className="divide-y divide-line">
                      <Dato label="Duración estimada">
                        {solicitud.servicio.duracion_estimada_minutos === null
                          ? '—'
                          : formatDuracion(solicitud.servicio.duracion_estimada_minutos)}
                      </Dato>
                      <Dato label="Modalidad">{formatModalidad(solicitud.servicio.modalidad)}</Dato>
                    </dl>
                  </Bloque>
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-4 [&>*:last-child]:flex-1">
                {solicitud.estado === 'RECHAZADA' && (
                  <Bloque id="detalle-rechazo-titulo" titulo="Rechazaste esta solicitud" icono={Ban} tono="critico">
                    {solicitud.motivoRechazo ? (
                      <dl>
                        <dt className="text-[12px] text-ink-500">Motivo de rechazo</dt>
                        <dd className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-6 text-ink-900">{solicitud.motivoRechazo}</dd>
                      </dl>
                    ) : (
                      <p className="text-[13.5px] text-ink-700">Sin motivo registrado.</p>
                    )}
                  </Bloque>
                )}

                {solicitud.cita && (
                  <Bloque id="detalle-cita-titulo" titulo="Cita confirmada" icono={CalendarClock} tono="positivo">
                    <p className="text-[15px] font-bold text-ink-900 first-letter:uppercase">
                      {formatCitaLarga(solicitud.cita.fechaInicio, solicitud.cita.zonaHoraria)}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-500">Hora local: {solicitud.cita.zonaHoraria}</p>
                    <p className="mt-1.5 flex flex-wrap gap-1.5 text-[12px] font-semibold">
                      <span className="rounded-full bg-emerald-brand/15 px-2 py-0.5 text-emerald-deep dark:text-emerald-brand">
                        {solicitud.cita.estado === 'CONFIRMADA' ? 'Confirmada' : ESTADO_CITA[solicitud.cita.estado]}
                      </span>
                      <span className="rounded-full bg-surface px-2 py-0.5 text-ink-700">{formatModalidad(solicitud.cita.modalidad)}</span>
                    </p>
                    {solicitud.cita.ubicacion && (
                      <p className="mt-2 flex items-start gap-1.5 text-[13.5px] text-ink-900">
                        <MapPin className="mt-0.5 size-4 shrink-0 text-ink-500" aria-hidden="true" />
                        <span className="whitespace-pre-wrap">{solicitud.cita.ubicacion}</span>
                      </p>
                    )}
                    {isSafeMeetingUrl(solicitud.cita.enlaceReunion) && (
                      <a
                        className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy-600 px-3.5 text-[13px] font-semibold text-white hover:bg-navy-700"
                        href={solicitud.cita.enlaceReunion}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Video className="size-4" aria-hidden="true" />
                        Abrir enlace de reunión
                      </a>
                    )}
                    {puedeFinalizar && (
                      <div className="mt-3 border-t border-emerald-brand/25 pt-3">
                        {confirmarFinalizacion ? (
                          <div className="space-y-3">
                            <p className="text-[13.5px] leading-6 text-ink-700">
                              Confirma que el servicio se realizó. La empresa podrá dejar una reseña después de esta acción.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Button type="button" disabled={finalizando} onClick={finalizarServicio}>
                                {finalizando ? 'Guardando…' : 'Confirmar finalización'}
                              </Button>
                              <Button type="button" variant="outline" disabled={finalizando} onClick={() => setConfirmarFinalizacion(false)}>
                                Cancelar
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Button type="button" variant="outline" onClick={() => setConfirmarFinalizacion(true)}>
                              <Check aria-hidden="true" />
                              Marcar servicio como completado
                            </Button>
                            <AyudaInfo tema="Completar servicio" texto={AYUDA_SOLICITUDES.completar} />
                          </div>
                        )}
                        {errorFinalizacion && <p role="alert" className="mt-2 text-sm text-destructive">{errorFinalizacion}</p>}
                      </div>
                    )}
                  </Bloque>
                )}

                {mostrarContacto && (
                  <Bloque id="detalle-contacto-titulo" titulo="Contacto liberado" icono={UserRoundCheck}>
                    {sinDatosContacto ? (
                      <p className="text-[13.5px] leading-6 text-ink-900">{FALLBACK_CONTACTO}</p>
                    ) : (
                      <dl className="flex flex-col gap-2">
                        <div className="flex items-start gap-2">
                          <Mail className="mt-0.5 size-4 shrink-0 text-ink-500" aria-hidden="true" />
                          <div className="min-w-0">
                            <dt className="text-[12px] text-ink-500">Correo empresarial</dt>
                            <dd className="break-all text-[13.5px] font-semibold text-ink-900">
                              {correoEmpresa ? <a href={`mailto:${correoEmpresa}`} className="hover:underline">{correoEmpresa}</a> : FALLBACK_CONTACTO}
                            </dd>
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <Phone className="mt-0.5 size-4 shrink-0 text-ink-500" aria-hidden="true" />
                          <div className="min-w-0">
                            <dt className="text-[12px] text-ink-500">Teléfono empresarial</dt>
                            <dd className="text-[13.5px] font-semibold text-ink-900">
                              {telefonoEmpresa ? <a href={`tel:${telefonoEmpresa.replace(/\s+/g, '')}`} className="hover:underline">{telefonoEmpresa}</a> : FALLBACK_CONTACTO}
                            </dd>
                          </div>
                        </div>
                      </dl>
                    )}
                    {solicitud.contactoLiberadoAt && (
                      <p className="mt-2 text-[12px] text-ink-500">Liberado el {formatFecha(solicitud.contactoLiberadoAt.slice(0, 10))}</p>
                    )}
                  </Bloque>
                )}

                <Bloque id="detalle-descripcion-titulo" titulo="Lo que necesita la empresa" icono={FileText}>
                  <p className="whitespace-pre-wrap text-[13.5px] leading-6 text-ink-900">{solicitud.descripcion}</p>
                </Bloque>
                {solicitud.servicio.nombre && !hayDatosLaterales && (
                  <Bloque id="detalle-servicio-titulo" titulo="Tu servicio" icono={Briefcase}>
                    {solicitud.servicio.descripcion && (
                      <p className="mb-1 text-[13px] leading-6 text-ink-700">{solicitud.servicio.descripcion}</p>
                    )}
                    <dl className="divide-y divide-line">
                      <Dato label="Duración estimada">
                        {solicitud.servicio.duracion_estimada_minutos === null
                          ? '—'
                          : formatDuracion(solicitud.servicio.duracion_estimada_minutos)}
                      </Dato>
                      <Dato label="Modalidad">{formatModalidad(solicitud.servicio.modalidad)}</Dato>
                    </dl>
                  </Bloque>
                )}
              </div>
              </div>
              <div className="rounded-xl border border-line bg-card p-4">
                <MarketplaceCitaActions
                  party="COLABORADOR"
                  requestId={solicitud.id}
                  requestState={solicitud.estado}
                  responseDeadline={solicitud.respuestaExpiraAt}
                  cancellationReason={solicitud.motivoCancelacion}
                  cita={solicitud.cita ? {
                    fecha_inicio: solicitud.cita.fechaInicio,
                    fecha_fin: solicitud.cita.fechaFin,
                    zona_horaria: solicitud.cita.zonaHoraria,
                    estado: solicitud.cita.estado,
                    reprogramacion_pendiente: solicitud.cita.reprogramacionPendiente,
                  } : null}
                  onUpdated={onCompletada ?? (() => undefined)}
                />
              </div>
            </div>
          )}
        </div>

        {mostrarAcciones && (
          <footer className="flex flex-col-reverse gap-2 border-t border-line bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            <p className="mr-auto hidden text-[12.5px] text-ink-500 sm:block">Al aceptar, la empresa podrá ver tus datos de contacto.</p>
            {onRechazar && (
              <Button type="button" variant="destructive" onClick={() => onRechazar?.(solicitud!)}>
                <X aria-hidden="true" />
                Rechazar solicitud
              </Button>
            )}
            {onAceptar && !solicitud.conflictoHorario && (
              <Button type="button" onClick={() => onAceptar?.(solicitud!)}>
                <Check aria-hidden="true" />
                Aceptar solicitud
              </Button>
            )}
          </footer>
        )}
      </div>
    </div>
  )
}

const ESTADO_CITA: Record<NonNullable<CollaboratorRequest['cita']>['estado'], string> = {
  PROGRAMADA: 'Programada',
  CONFIRMADA: 'Confirmada',
  COMPLETADA: 'Completada',
  CANCELADA: 'Cancelada',
}
