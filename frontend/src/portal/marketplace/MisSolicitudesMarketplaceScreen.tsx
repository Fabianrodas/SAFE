import { CalendarClock, ChevronRight, CircleAlert, Mail, MapPin, Phone, RefreshCw, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ApiRequestError,
  createMarketplaceCheckoutIntent,
  createMarketplaceCompanyReview,
  getMarketplacePaymentStatus,
  getMarketplaceRequest,
  getMarketplaceRequests,
  simulateMarketplacePaymentEvent,
  type MarketplacePaymentEventType,
  type MarketplacePaymentStatusResponse,
} from '@/api/public'
import type {
  MarketplaceCompanyRequestDto,
  MarketplaceRequestState,
} from '@/api/public'
import { Button } from '@/components/ui/button'
import { Card } from '@/portal/components/Card'
import { Pagination } from '@/portal/components/Pagination'
import { usePortalData } from '@/portal/PortalDataContext'
import { Migas } from '@/portal/components/Migas'
import { MarketplaceCitaActions } from '@/portal/components/MarketplaceCitaActions'

type RequestFilter = 'TODAS' | MarketplaceRequestState

const STATE_LABEL: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'Pendiente de pago',
  PAGADA: 'Pago confirmado',
  ENVIADA: 'Enviada al profesional',
  ACEPTADA: 'Aceptada',
  RECHAZADA: 'Rechazada',
  CONTACTO_LIBERADO: 'Contacto liberado',
  FINALIZADA: 'Finalizada',
  CANCELADA: 'Cancelada',
  CADUCADA: 'Venció el plazo',
}

const STATE_STYLE: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'bg-amber-soft text-amber-deep',
  PAGADA: 'bg-navy-100 text-navy-700',
  ENVIADA: 'bg-navy-100 text-navy-700',
  ACEPTADA: 'bg-emerald-soft text-emerald-deep',
  RECHAZADA: 'bg-danger-soft text-destructive',
  CONTACTO_LIBERADO: 'bg-emerald-soft text-emerald-deep',
  FINALIZADA: 'bg-surface text-ink-700',
  CANCELADA: 'bg-danger-soft text-destructive',
  CADUCADA: 'bg-surface text-ink-600',
}

const STATE_ACCENT: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'bg-amber-brand',
  PAGADA: 'bg-navy-500',
  ENVIADA: 'bg-navy-500',
  ACEPTADA: 'bg-emerald-brand',
  RECHAZADA: 'bg-destructive',
  CONTACTO_LIBERADO: 'bg-emerald-brand',
  FINALIZADA: 'bg-ink-500',
  CANCELADA: 'bg-destructive',
  CADUCADA: 'bg-ink-400',
}

const FILTERS: { value: RequestFilter; label: string }[] = [
  { value: 'TODAS', label: 'Todas' },
  ...Object.entries(STATE_LABEL).map(([value, label]) => ({
    value: value as MarketplaceRequestState,
    label,
  })),
]

/** "PENDIENTE_PAGO" → "Pendiente pago": nunca mostrar códigos internos al usuario. */
function legible(valor: string | null | undefined): string {
  if (!valor) return '—'
  const texto = valor.replace(/_/g, ' ').toLowerCase()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

function formatMoney(value: string | null): string {
  if (value === null) return 'Monto no disponible'
  const amount = Number(value)
  if (!Number.isFinite(amount)) return 'Monto no disponible'
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(amount)
}

/** Fecha y hora preferidas; pueden faltar en solicitudes del flujo del colaborador. */
function formatSlot(fecha: string | null, hora: string | null): string {
  if (!fecha) return 'Por coordinar'
  return hora ? `${formatDate(fecha)} · ${hora.slice(0, 5)}` : formatDate(fecha)
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium' }).format(date)
}

function formatAppointmentDate(value: string, timeZone: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return new Intl.DateTimeFormat('es-EC', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone,
    }).format(date)
  } catch {
    return new Intl.DateTimeFormat('es-EC', { dateStyle: 'full', timeStyle: 'short' }).format(date)
  }
}

function StatusBadge({ state, holdExpired = false }: { state: MarketplaceRequestState; holdExpired?: boolean }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATE_STYLE[state]}`}>
      {holdExpired && state === 'PENDIENTE_PAGO' ? 'Retención vencida' : STATE_LABEL[state]}
    </span>
  )
}

function iniciales(nombres: string, apellidos: string): string {
  return `${nombres.trim().charAt(0)}${apellidos.trim().charAt(0)}`.toUpperCase()
}

function RequestCard({ request }: { request: MarketplaceCompanyRequestDto }) {
  const holdExpired =
    request.estado === 'PENDIENTE_PAGO' && request.hold_expira_at !== null && !request.hold_vigente
  const enlace = `/app/marketplace/solicitudes/${encodeURIComponent(request.id)}`
  return (
    <article className="relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 py-4 pl-5 pr-4 md:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.7fr)_auto]">
      <span aria-hidden="true" className={`absolute inset-y-3 left-0 w-1 rounded-r-full ${STATE_ACCENT[request.estado]}`} />
      <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-full bg-navy-100 text-[13px] font-bold text-navy-700">
        {iniciales(request.profesional.nombres, request.profesional.apellidos)}
      </span>
      <div className="min-w-0">
        <h2 className="truncate text-[15px] font-semibold text-ink-900">
          {request.servicio.nombre ?? 'Servicio profesional'}
        </h2>
        <p className="truncate text-[13px] text-ink-500">
          {request.profesional.nombres} {request.profesional.apellidos} · {request.profesional.profesion}
        </p>
      </div>
      <dl className="col-span-2 grid grid-cols-2 gap-3 md:col-span-1 md:grid-cols-1 md:gap-0.5">
        <div className="flex items-center gap-1.5 text-[13px] text-ink-700">
          <dt className="sr-only">Fecha solicitada</dt>
          <CalendarClock className="h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
          <dd>{formatSlot(request.fecha_preferida, request.hora_preferida)}</dd>
        </div>
        <div className="text-[12px] text-ink-500">
          <dt className="sr-only">Creada</dt>
          <dd>Creada {formatDate(request.created_at)}</dd>
        </div>
      </dl>
      <div className="col-span-2 flex items-center justify-between gap-3 md:col-span-1 md:block">
        <span className="sr-only">Cotización</span>
        <p className="num text-[15px] font-semibold text-ink-900">{formatMoney(request.monto_cotizado)}</p>
        <span className="md:mt-1 md:block"><StatusBadge state={request.estado} holdExpired={holdExpired} /></span>
      </div>
      <Link
        to={enlace}
        className="col-span-2 inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-line px-3.5 text-[13px] font-semibold text-navy-700 transition-[background-color,transform] duration-[var(--dur-fast)] hover:bg-surface active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 md:col-span-1"
      >
        Ver seguimiento
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  )
}

function RequestDetail({ request, onPaymentUpdated }: {
  request: MarketplaceCompanyRequestDto
  onPaymentUpdated: () => void
}) {
  const contactReleased = request.contacto_profesional !== null
  const [paymentStatus, setPaymentStatus] = useState<MarketplacePaymentStatusResponse | null>(null)
  const [paymentError, setPaymentError] = useState('')
  const [paymentErrorCode, setPaymentErrorCode] = useState('')
  const [paymentSuccess, setPaymentSuccess] = useState('')
  const [paymentBusy, setPaymentBusy] = useState(false)
  const paymentKeyRef = useRef(crypto.randomUUID())
  const status = paymentStatus?.solicitud_estado ?? request.estado
  const holdExpiresAt = paymentStatus?.hold_expira_at ?? request.hold_expira_at
  const holdIsValid = paymentStatus?.hold_vigente ?? request.hold_vigente
  const payment = paymentStatus?.pago ?? request.pago
  const holdExpired = status === 'PENDIENTE_PAGO' && holdExpiresAt !== null && !holdIsValid
  const canContinuePayment = status === 'PENDIENTE_PAGO' && holdIsValid
  const refundedAfterExpiry = payment?.estado === 'REEMBOLSADO' && holdExpired
  const [rating, setRating] = useState('5')
  const [comment, setComment] = useState('')
  const [review, setReview] = useState(request.resena ?? null)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewSending, setReviewSending] = useState(false)

  const startPayment = async () => {
    if (paymentBusy || !canContinuePayment) return
    setPaymentBusy(true)
    setPaymentError('')
    setPaymentErrorCode('')
    setPaymentSuccess('')
    if (payment?.estado === 'RECHAZADO') paymentKeyRef.current = crypto.randomUUID()
    try {
      const current = await createMarketplaceCheckoutIntent(request.id, paymentKeyRef.current)
      setPaymentStatus(current)
      if (current.solicitud_estado === 'ENVIADA') {
        setPaymentSuccess('Solicitud enviada al profesional.')
        onPaymentUpdated()
      }
    } catch (error) {
      const message = error instanceof ApiRequestError
        ? error.message
        : 'No pudimos iniciar el pago. Intenta nuevamente.'
      const code = error instanceof ApiRequestError ? error.code : ''
      try {
        const current = await getMarketplacePaymentStatus(request.id)
        setPaymentStatus(current)
        if (current.pago?.estado === 'PENDIENTE' || current.solicitud_estado === 'ENVIADA') {
          setPaymentError('')
          setPaymentErrorCode('')
          if (current.solicitud_estado === 'ENVIADA') onPaymentUpdated()
        } else {
          setPaymentError(message)
          setPaymentErrorCode(code)
          if (!current.hold_vigente) onPaymentUpdated()
        }
      } catch {
        setPaymentError(message)
        setPaymentErrorCode(code)
      }
    } finally {
      setPaymentBusy(false)
    }
  }

  const refreshPaymentStatus = async () => {
    if (paymentBusy) return
    setPaymentBusy(true)
    setPaymentError('')
    try {
      const current = await getMarketplacePaymentStatus(request.id)
      setPaymentStatus(current)
      if (current.solicitud_estado === 'ENVIADA' || !current.hold_vigente) onPaymentUpdated()
    } catch (error) {
      setPaymentError(error instanceof ApiRequestError
        ? error.message
        : 'No pudimos actualizar el estado del pago.')
    } finally {
      setPaymentBusy(false)
    }
  }

  const submitPaymentEvent = async (type: MarketplacePaymentEventType) => {
    const paymentId = paymentStatus?.pago?.id
    if (paymentBusy || !paymentId) return
    setPaymentBusy(true)
    setPaymentError('')
    setPaymentErrorCode('')
    try {
      const current = await simulateMarketplacePaymentEvent(paymentId, type)
      setPaymentStatus(current)
      if (current.solicitud_estado === 'ENVIADA') {
        setPaymentSuccess('Solicitud enviada al profesional.')
        onPaymentUpdated()
      } else if (current.pago?.estado === 'RECHAZADO') {
        paymentKeyRef.current = crypto.randomUUID()
        setPaymentError('El pago de prueba fue rechazado. La solicitud no se envió; puedes intentarlo de nuevo mientras siga vigente la retención.')
      }
    } catch (error) {
      setPaymentError(error instanceof ApiRequestError
        ? error.message
        : 'No pudimos simular el resultado del pago. Intenta nuevamente.')
    } finally {
      setPaymentBusy(false)
    }
  }

  const submitReview = async () => {
    if (reviewSending) return
    setReviewSending(true)
    setReviewError(null)
    try {
      const created = await createMarketplaceCompanyReview(request.id, {
        calificacion: Number(rating),
        ...(comment.trim() ? { comentario: comment.trim() } : {}),
      })
      setReview(created)
    } catch (error) {
      setReviewError(error instanceof ApiRequestError ? error.message : 'No pudimos guardar la reseña. Intenta otra vez.')
    } finally {
      setReviewSending(false)
    }
  }
  const lifecycleUpdated = () => {
    setPaymentStatus(null)
    onPaymentUpdated()
  }
  return (
    <div className="space-y-4">
      <Card as="section" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Solicitud Marketplace</p>
            <h2 className="mt-1 text-xl font-bold text-ink-900">
              {request.servicio.nombre ?? 'Servicio profesional'}
            </h2>
            <p className="mt-1 text-sm text-ink-600">
              {request.profesional.nombres} {request.profesional.apellidos} · {request.profesional.profesion}
            </p>
          </div>
          <StatusBadge state={status} holdExpired={holdExpired} />
        </div>
        {holdExpired && (
          <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">
            La retención venció. El horario volvió a estar disponible y esta solicitud ya no puede pagarse. Vuelve al Marketplace y elige otro horario para enviar una nueva solicitud.
          </p>
        )}
        {request.conflicto_horario && (
          <div role="alert" className="flex flex-col gap-3 rounded-lg border border-amber-brand/30 bg-amber-soft p-4 text-sm leading-6 text-ink-700 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <CircleAlert className="mt-1 size-4 shrink-0 text-amber-deep dark:text-amber-brand" aria-hidden="true" />
              <p>Este horario coincide con otra reserva o cita confirmada. No vuelvas a pagar: el colaborador debe revisar el conflicto y, si no puede atenderte, rechazar la solicitud para procesar la devolución.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 sm:pl-6">
              <Button type="button" variant="outline" onClick={onPaymentUpdated}>Actualizar estado</Button>
              <Link to="/app/marketplace" className="inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-sm font-semibold text-navy-700 hover:bg-surface">
                Buscar otro horario
              </Link>
            </div>
          </div>
        )}
        <dl className="grid gap-4 border-t border-line/70 pt-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Fecha preferida</dt>
            <dd className="mt-1 text-sm font-medium text-ink-900">
              {formatSlot(request.fecha_preferida, request.hora_preferida)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Cotización guardada</dt>
            <dd className="mt-1 text-sm font-medium text-ink-900">
              {formatMoney(request.monto_cotizado)} {request.moneda}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Descripción</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-ink-800">
              {request.descripcion}
            </dd>
          </div>
          {request.motivo_rechazo && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Motivo de rechazo</dt>
              <dd role="status" className="mt-1 rounded-lg bg-red-50 p-3 text-sm text-red-900">
                {request.motivo_rechazo}
              </dd>
            </div>
          )}
          {request.motivo_cancelacion && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Motivo de cancelación</dt>
              <dd role="status" className="mt-1 rounded-lg bg-surface p-3 text-sm text-ink-700">
                {request.motivo_cancelacion}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      {payment && (
        <Card as="section" aria-labelledby="request-payment-heading">
          <h2 id="request-payment-heading" className="text-sm font-semibold text-ink-900">
            Estado del pago
          </h2>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-500">Resultado</dt>
              <dd className="font-medium text-ink-900">{legible(payment.estado)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Total</dt>
              <dd className="font-medium text-ink-900">{formatMoney(payment.monto)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Comisión registrada</dt>
              <dd className="font-medium text-ink-900">
                {formatMoney(payment.comision)} ({payment.comision_porcentaje}%)
              </dd>
            </div>
          </dl>
          {refundedAfterExpiry && (
            <p role="status" className="mt-3 rounded-lg border border-amber-brand/30 bg-amber-soft p-3 text-sm leading-6 text-ink-700">
              El pago se confirmó cuando la retención ya había vencido. La devolución quedó registrada y el horario está libre; busca otro horario si todavía necesitas el servicio.
            </p>
          )}
        </Card>
      )}

      {canContinuePayment && (
        <Card as="section" aria-labelledby="request-payment-continuation-heading" className="space-y-3">
          <h2 id="request-payment-continuation-heading" className="text-sm font-semibold text-ink-900">
            Completa el pago para enviar esta solicitud
          </h2>
          {holdExpiresAt && (
            <p className="text-sm text-ink-600">
              El horario se retiene hasta {formatAppointmentDate(holdExpiresAt, request.profesional.zona_horaria)}.
            </p>
          )}
          {paymentSuccess && <p role="status" className="text-sm text-emerald-800">{paymentSuccess}</p>}
          {paymentError && (
            <div role="alert" className="space-y-2 text-sm text-red-700">
              <p>{paymentError}</p>
              {paymentErrorCode === 'PAYMENT_METHOD_REQUIRED' && (
                <Link to="/app/plan/metodos-pago" className="font-semibold underline">
                  Administrar métodos de pago
                </Link>
              )}
            </div>
          )}
          {paymentStatus?.pago?.estado === 'PENDIENTE' && paymentStatus.simulacion_permitida && (
            <div className="space-y-3">
              <p className="rounded-lg border border-amber-brand/40 bg-amber-soft px-3 py-2 text-sm text-ink-700">
                Modo de prueba: no se realiza ningún cobro real.
              </p>
              <p className="text-sm font-semibold text-ink-900">Total: {formatMoney(paymentStatus.pago.monto)}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={paymentBusy} onClick={() => void submitPaymentEvent('payment.failed')}>
                  Simular pago rechazado
                </Button>
                <Button type="button" disabled={paymentBusy} onClick={() => void submitPaymentEvent('payment.succeeded')}>
                  {paymentBusy ? 'Procesando…' : 'Simular pago aprobado'}
                </Button>
              </div>
            </div>
          )}
          {paymentStatus?.pago?.estado === 'PENDIENTE' && !paymentStatus.simulacion_permitida && (
            <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-ink-700">
              <span>El pago está pendiente de confirmación.</span>
              <Button type="button" variant="outline" disabled={paymentBusy} onClick={() => void refreshPaymentStatus()}>
                {paymentBusy ? 'Actualizando…' : 'Actualizar estado'}
              </Button>
            </div>
          )}
          {paymentStatus?.solicitud_estado === 'ENVIADA' && !paymentSuccess && (
            <p role="status" className="text-sm text-emerald-800">Solicitud enviada al profesional.</p>
          )}
          {paymentStatus?.pago?.estado === 'RECHAZADO' && (
            <p role="status" className="text-sm text-red-700">El pago anterior fue rechazado. Puedes volver a intentarlo mientras la retención siga vigente.</p>
          )}
          <Button type="button" variant={payment ? 'outline' : 'default'} disabled={paymentBusy} onClick={() => void startPayment()}>
            {paymentBusy ? 'Procesando…' : payment?.estado === 'RECHAZADO' ? 'Reintentar pago' : 'Continuar pago'}
          </Button>
        </Card>
      )}

      {paymentSuccess && !canContinuePayment && (
        <Card role="status" className="text-sm text-emerald-800">{paymentSuccess}</Card>
      )}

      <Card as="section" aria-labelledby="request-appointment-heading">
        <h2 id="request-appointment-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-900">
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          Cita
        </h2>
        {request.cita ? (
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-500">Inicio</dt>
              <dd className="font-medium text-ink-900">
                {formatAppointmentDate(request.cita.fecha_inicio, request.cita.zona_horaria)} · {request.cita.zona_horaria}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Estado y modalidad</dt>
              <dd className="font-medium text-ink-900">
                {legible(request.cita.estado)} · {legible(request.cita.modalidad)}
              </dd>
            </div>
            {request.cita.ubicacion && (
              <div className="flex items-start gap-2 sm:col-span-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-ink-500">Ubicación</dt>
                  <dd className="font-medium text-ink-900">{request.cita.ubicacion}</dd>
                </div>
              </div>
            )}
            {request.cita.enlace_reunion?.startsWith('https://') && (
              <div className="sm:col-span-2">
                <a
                  href={request.cita.enlace_reunion}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-navy-700 underline"
                >
                  Abrir enlace de reunión
                </a>
              </div>
            )}
          </dl>
        ) : (
          <p className="mt-2 text-sm leading-6 text-ink-600">
            La cita aparecerá aquí cuando el profesional acepte la solicitud.
          </p>
        )}
      </Card>

      <Card as="section">
        <MarketplaceCitaActions
          party="EMPRESA"
          requestId={request.id}
          requestState={status}
          responseDeadline={request.respuesta_expira_at}
          cancellationReason={request.motivo_cancelacion}
          cita={request.cita}
          onUpdated={lifecycleUpdated}
        />
      </Card>

      <Card as="section" aria-labelledby="request-contact-heading">
        <h2 id="request-contact-heading" className="text-sm font-semibold text-ink-900">
          Contacto del profesional
        </h2>
        {contactReleased && request.contacto_profesional ? (
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <Mail className="mt-0.5 h-4 w-4 text-ink-500" aria-hidden="true" />
              <div>
                <dt className="text-xs text-ink-500">Correo</dt>
                <dd className="font-medium text-ink-900">
                  {request.contacto_profesional.correo ?? 'No disponible'}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Phone className="mt-0.5 h-4 w-4 text-ink-500" aria-hidden="true" />
              <div>
                <dt className="text-xs text-ink-500">Teléfono</dt>
                <dd className="font-medium text-ink-900">
                  {request.contacto_profesional.telefono ?? 'No disponible'}
                </dd>
              </div>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-sm leading-6 text-ink-600">
            El contacto se habilitará cuando el profesional acepte y se confirme la cita.
          </p>
        )}
      </Card>

      {status === 'FINALIZADA' && (
        <Card as="section" aria-labelledby="request-review-heading" className="space-y-3">
          <h2 id="request-review-heading" className="text-sm font-semibold text-ink-900">Reseña del servicio</h2>
          {review ? (
            <div role="status" className="space-y-1 text-sm text-ink-700">
              <p>Tu reseña: {review.calificacion}/5 · {review.estado === 'PUBLICADA' ? 'Publicada' : 'Oculta'}</p>
              {review.comentario && <p className="whitespace-pre-wrap">{review.comentario}</p>}
            </div>
          ) : request.cita?.estado === 'COMPLETADA' ? (
            <div className="space-y-3">
              <label className="block text-sm text-ink-700" htmlFor="marketplace-review-rating">Calificación</label>
              <select id="marketplace-review-rating" value={rating} onChange={(event) => setRating(event.target.value)} className="min-h-10 rounded-lg border border-line px-3">
                {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value}/5</option>)}
              </select>
              <label className="block text-sm text-ink-700" htmlFor="marketplace-review-comment">Comentario (opcional)</label>
              <textarea id="marketplace-review-comment" value={comment} maxLength={2000} onChange={(event) => setComment(event.target.value)} className="min-h-24 w-full rounded-lg border border-line p-3" />
              {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
              <Button type="button" onClick={submitReview} disabled={reviewSending}>
                {reviewSending ? 'Guardando…' : 'Publicar reseña'}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-ink-600">Podrás dejar una reseña cuando la cita figure como completada.</p>
          )}
        </Card>
      )}
    </div>
  )
}

export function MisSolicitudesMarketplaceScreen() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { empresaActivaId, companyContextLoading, companyContextUnavailable } = usePortalData()
  const [filter, setFilter] = useState<RequestFilter>('TODAS')
  const [page, setPage] = useState(1)
  const [requests, setRequests] = useState<MarketplaceCompanyRequestDto[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [detail, setDetail] = useState<MarketplaceCompanyRequestDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [loadedViewKey, setLoadedViewKey] = useState<string | null>(null)
  const viewKey = JSON.stringify([empresaActivaId, id ?? null, filter, page])

  useEffect(() => {
    let current = true
    const requestViewKey = JSON.stringify([empresaActivaId, id ?? null, filter, page])
    if (companyContextLoading || companyContextUnavailable) {
      return () => {
        current = false
      }
    }
    if (id) {
      void getMarketplaceRequest(id)
        .then((result) => {
          if (current) {
            setDetail(result)
            setError(null)
          }
        })
        .catch((reason: unknown) => {
          if (!current) return
          setDetail(null)
          setError(reason instanceof ApiRequestError ? reason.message : 'No pudimos cargar la solicitud.')
        })
        .finally(() => {
          if (current) {
            setLoadedViewKey(requestViewKey)
            setLoading(false)
          }
        })
    } else {
      void getMarketplaceRequests({
        ...(filter === 'TODAS' ? {} : { estado: filter }),
        page,
        pageSize: 10,
      })
        .then((result) => {
          if (current) {
            setRequests(result.items)
            setTotal(result.total)
            setTotalPages(result.total_pages)
            setError(null)
          }
        })
        .catch((reason: unknown) => {
          if (!current) return
          setError(reason instanceof ApiRequestError ? reason.message : 'No pudimos cargar tus solicitudes.')
        })
        .finally(() => {
          if (current) {
            setLoadedViewKey(requestViewKey)
            setLoading(false)
          }
        })
    }
    return () => {
      current = false
    }
  }, [companyContextLoading, companyContextUnavailable, empresaActivaId, filter, id, page, retry])

  const waitingForCurrentView =
    companyContextLoading ||
    (!companyContextUnavailable && (loading || loadedViewKey !== viewKey))

  const retryLoad = () => {
    setLoading(true)
    setError(null)
    setRetry((value) => value + 1)
  }

  const changeFilter = (value: RequestFilter) => {
    if (value === filter && page === 1) {
      retryLoad()
      return
    }
    setLoading(true)
    setError(null)
    setFilter(value)
    setPage(1)
  }

  const changePage = (value: number) => {
    setLoading(true)
    setError(null)
    setPage(value)
  }

  return (
    <div className="flex flex-col gap-5">
      {id ? (
        <>
          <Migas
            etiqueta="Mis solicitudes"
            actual="Seguimiento"
            onVolver={() => {
              setLoading(true)
              navigate('/app/marketplace/solicitudes')
            }}
          />
          <header>
            <h1 className="text-[28px] font-bold leading-tight text-ink-900">Seguimiento de solicitud</h1>
            <p className="mt-1.5 text-sm text-ink-600">
              Revisa el estado del pago, la respuesta del profesional y los detalles de la cita.
            </p>
          </header>
          {companyContextUnavailable ? (
            <Card role="alert">No pudimos confirmar la empresa activa. Recarga para intentarlo de nuevo.</Card>
          ) : waitingForCurrentView ? (
            <p role="status" className="rounded-xl border border-line bg-card p-5 text-sm text-ink-600">
              Cargando seguimiento…
            </p>
          ) : error ? (
            <Card role="alert" className="space-y-3">
              <p>{error}</p>
              <Button type="button" variant="outline" onClick={retryLoad}>
                <RefreshCw aria-hidden="true" /> Reintentar
              </Button>
            </Card>
          ) : detail ? (
            <RequestDetail key={detail.id} request={detail} onPaymentUpdated={retryLoad} />
          ) : (
            <Card role="status">No encontramos esta solicitud.</Card>
          )}
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-[28px] font-bold leading-tight text-ink-900">Mis solicitudes</h1>
              <p className="mt-1.5 text-[14.5px] text-ink-700">
                Sigue el estado de tus pagos, solicitudes y citas con profesionales.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={retryLoad} disabled={loading}>
                <RefreshCw aria-hidden="true" /> Actualizar
              </Button>
              <Button type="button" onClick={() => navigate('/app/marketplace')}>
                <Search aria-hidden="true" /> Buscar profesionales
              </Button>
            </div>
          </header>
          <div role="group" aria-label="Filtrar por estado" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {FILTERS.map((option) => {
              const activo = filter === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => changeFilter(option.value)}
                  className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 text-[13px] font-semibold transition-[background-color,color,transform] duration-[var(--dur-fast)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                    activo ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:bg-surface'
                  }`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
          {companyContextUnavailable ? (
            <Card role="alert">No pudimos confirmar la empresa activa. Recarga para intentarlo de nuevo.</Card>
          ) : waitingForCurrentView ? (
            <p role="status" className="rounded-xl border border-line bg-card p-5 text-sm text-ink-600">
              Cargando solicitudes…
            </p>
          ) : error ? (
            <Card role="alert" className="space-y-3">
              <p className="flex items-center gap-2"><CircleAlert aria-hidden="true" />{error}</p>
              <Button type="button" variant="outline" onClick={retryLoad}>
                <RefreshCw aria-hidden="true" /> Reintentar
              </Button>
            </Card>
          ) : requests.length === 0 ? (
            <Card role="status" className="text-sm text-ink-600">
              {filter === 'TODAS'
                ? 'Todavía no tienes solicitudes de servicios.'
                : 'No hay solicitudes con ese estado.'}
            </Card>
          ) : (
            <>
              <section aria-label="Solicitudes" className="overflow-hidden rounded-xl border border-line bg-card">
                <p className="border-b border-line/70 bg-surface/60 px-5 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-ink-500" aria-live="polite">
                  {total} {total === 1 ? 'solicitud' : 'solicitudes'}
                </p>
                <div className="divide-y divide-line/70">
                  {requests.map((request) => <RequestCard key={request.id} request={request} />)}
                </div>
              </section>
              <Pagination
                paginaActual={page}
                totalPaginas={totalPages}
                onChange={changePage}
                ariaLabel="Páginas de mis solicitudes"
              />
            </>
          )}
        </>
      )}
    </div>
  )
}
