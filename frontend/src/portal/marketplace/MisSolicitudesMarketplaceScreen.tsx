import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronRight,
  CircleAlert,
  Inbox,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Star,
  UserRound,
  Video,
  Wallet,
  XCircle,
} from 'lucide-react'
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

type RequestFilter = 'TODAS' | MarketplaceRequestState

const STATE_LABEL: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'Pendiente de pago',
  PAGADA: 'Pago confirmado',
  ENVIADA: 'Enviada al profesional',
  ACEPTADA: 'Aceptada',
  RECHAZADA: 'Rechazada',
  CONTACTO_LIBERADO: 'Contacto liberado',
  FINALIZADA: 'Finalizada',
}

// Tonos de marca con transparencia: se leen igual en modo claro y oscuro.
const STATE_STYLE: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  PAGADA: 'bg-navy-500/12 text-navy-600 dark:text-navy-100',
  ENVIADA: 'bg-navy-500/12 text-navy-600 dark:text-navy-100',
  ACEPTADA: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  RECHAZADA: 'bg-destructive/12 text-destructive',
  CONTACTO_LIBERADO: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  FINALIZADA: 'bg-surface text-ink-700',
}

const STATE_DOT: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'bg-amber-brand',
  PAGADA: 'bg-navy-500',
  ENVIADA: 'bg-navy-500',
  ACEPTADA: 'bg-emerald-brand',
  RECHAZADA: 'bg-destructive',
  CONTACTO_LIBERADO: 'bg-emerald-brand',
  FINALIZADA: 'bg-ink-500',
}

const FILTERS: { value: RequestFilter; label: string }[] = [
  { value: 'TODAS', label: 'Todas' },
  { value: 'PENDIENTE_PAGO', label: 'Pendiente de pago' },
  { value: 'PAGADA', label: 'Pago confirmado' },
  { value: 'ENVIADA', label: 'Enviada' },
  { value: 'ACEPTADA', label: 'Aceptada' },
  { value: 'CONTACTO_LIBERADO', label: 'Contacto liberado' },
  { value: 'FINALIZADA', label: 'Finalizada' },
  { value: 'RECHAZADA', label: 'Rechazada' },
]

/** Etapas del recorrido de una solicitud, en orden. */
const FLOW_STEPS = ['Pago', 'Envío', 'Aceptación', 'Contacto', 'Finalizada'] as const

const FLOW_INDEX: Record<Exclude<MarketplaceRequestState, 'RECHAZADA'>, number> = {
  PENDIENTE_PAGO: 0,
  PAGADA: 1,
  ENVIADA: 1,
  ACEPTADA: 2,
  CONTACTO_LIBERADO: 3,
  FINALIZADA: 5,
}

function nextStepHint(request: MarketplaceCompanyRequestDto, holdExpired: boolean): string {
  switch (request.estado) {
    case 'PENDIENTE_PAGO':
      return holdExpired ? 'La reserva del horario venció' : 'Completa el pago para enviar la solicitud'
    case 'PAGADA':
      return 'Pago confirmado, enviando al profesional'
    case 'ENVIADA':
      return 'Esperando la respuesta del profesional'
    case 'ACEPTADA':
      return 'El profesional aceptó tu solicitud'
    case 'CONTACTO_LIBERADO':
      return 'Ya puedes contactar al profesional'
    case 'FINALIZADA':
      return request.resena ? 'Servicio finalizado y calificado' : 'Servicio finalizado: deja tu reseña'
    case 'RECHAZADA':
      return request.pago?.estado === 'REEMBOLSADO'
        ? 'Rechazada por el profesional · pago reembolsado'
        : 'Rechazada por el profesional'
  }
}

function initials(nombres: string, apellidos: string): string {
  return `${nombres.trim().charAt(0)}${apellidos.trim().charAt(0)}`.toUpperCase()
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

const PAGO_ESTADO: Record<NonNullable<MarketplaceCompanyRequestDto['pago']>['estado'], string> = {
  PENDIENTE: 'Pendiente',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
  REEMBOLSADO: 'Reembolsado',
}

const CITA_ESTADO: Record<NonNullable<MarketplaceCompanyRequestDto['cita']>['estado'], string> = {
  PROGRAMADA: 'Programada',
  CONFIRMADA: 'Confirmada',
  COMPLETADA: 'Completada',
  CANCELADA: 'Cancelada',
}

const MODALIDAD: Record<NonNullable<MarketplaceCompanyRequestDto['cita']>['modalidad'], string> = {
  VIRTUAL: 'Virtual',
  PRESENCIAL: 'Presencial',
  AMBAS: 'Mixta',
}

function datePart(value: string, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat('es-EC', { ...options, timeZone }).format(date)
  } catch {
    return new Intl.DateTimeFormat('es-EC', options).format(date)
  }
}

const formatMonthShort = (value: string, timeZone: string) =>
  datePart(value, timeZone, { month: 'short' }).replace('.', '')
const formatDayNumber = (value: string, timeZone: string) => datePart(value, timeZone, { day: 'numeric' })

/** Versión corta para las tarjetas del listado: "27 nov 2026 · 14:00". */
function formatAppointmentShort(value: string, timeZone: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const parts = (zone?: string) => {
    const opts = zone ? { timeZone: zone } : {}
    return `${new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', ...opts }).format(date)} · ${new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit', hour12: false, ...opts }).format(date)}`
  }
  try {
    return parts(timeZone)
  } catch {
    return parts()
  }
}

function StatusBadge({ state, holdExpired = false }: { state: MarketplaceRequestState; holdExpired?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${STATE_STYLE[state]}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${STATE_DOT[state]}`} />
      {holdExpired && state === 'PENDIENTE_PAGO' ? 'Retención vencida' : STATE_LABEL[state]}
    </span>
  )
}

function FlowProgress({ request }: { request: MarketplaceCompanyRequestDto }) {
  if (request.estado === 'RECHAZADA') return null
  const current = FLOW_INDEX[request.estado]
  const label = current >= FLOW_STEPS.length ? 'Completada' : `Etapa ${current + 1} de ${FLOW_STEPS.length}: ${FLOW_STEPS[current]}`
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1" role="img" aria-label={label}>
        {FLOW_STEPS.map((step, index) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded-full ${
              index < current
                ? 'bg-emerald-brand'
                : index === current
                  ? 'bg-navy-500'
                  : 'bg-line'
            }`}
          />
        ))}
      </div>
      <span className="text-[11.5px] font-medium text-ink-500" aria-hidden="true">{label}</span>
    </div>
  )
}

function isHoldExpired(request: MarketplaceCompanyRequestDto): boolean {
  return request.estado === 'PENDIENTE_PAGO' && request.hold_expira_at !== null && !request.hold_vigente
}

/** Solicitudes que esperan algo de la empresa: pagar o calificar el servicio. */
function needsCompanyAction(request: MarketplaceCompanyRequestDto): boolean {
  return (
    (request.estado === 'PENDIENTE_PAGO' && !isHoldExpired(request)) ||
    (request.estado === 'FINALIZADA' && !request.resena)
  )
}

/** Avatares con los mismos tonos de marca que las tarjetas del marketplace. */
const AVATAR_TONES = [
  'from-navy-500 to-navy-700',
  'from-emerald-brand to-emerald-deep',
  'from-amber-brand to-amber-deep',
  'from-navy-600 to-emerald-deep',
] as const

function avatarTone(id: string): string {
  let sum = 0
  for (const char of id) sum = (sum + char.charCodeAt(0)) % 997
  return AVATAR_TONES[sum % AVATAR_TONES.length]
}

/** Franja con lo que requiere atención y la próxima cita, a partir de las solicitudes visibles. */
function AttentionStrip({ requests, now }: { requests: MarketplaceCompanyRequestDto[]; now: number }) {
  const pending = requests.filter(needsCompanyAction)
  const upcoming = requests
    .filter((request) => request.cita && request.estado !== 'RECHAZADA' && new Date(request.cita.fecha_inicio).getTime() > now)
    .sort((a, b) => new Date(a.cita!.fecha_inicio).getTime() - new Date(b.cita!.fecha_inicio).getTime())[0]
  if (pending.length === 0 && !upcoming) return null
  const payments = pending.filter((request) => request.estado === 'PENDIENTE_PAGO').length
  const reviews = pending.length - payments
  const pendingText = [
    payments > 0 && `${payments} ${payments === 1 ? 'pago pendiente' : 'pagos pendientes'}`,
    reviews > 0 && `${reviews} ${reviews === 1 ? 'reseña por dejar' : 'reseñas por dejar'}`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*:only-child]:sm:col-span-2">
      {pending.length > 0 && (
        <Link
          to={`/app/marketplace/solicitudes/${encodeURIComponent(pending[0].id)}`}
          className="group flex items-center gap-3 rounded-2xl border border-amber-brand/40 bg-amber-brand/10 px-4 py-3 transition-colors hover:bg-amber-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-brand/50"
        >
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-brand/20 text-amber-deep dark:text-amber-brand">
            <CircleAlert className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-ink-900">Requiere tu atención</span>
            <span className="block truncate text-[12.5px] text-ink-700">{pendingText}</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-amber-deep transition-transform duration-200 group-hover:translate-x-0.5 dark:text-amber-brand" aria-hidden="true" />
        </Link>
      )}
      {upcoming?.cita && (
        <Link
          to={`/app/marketplace/solicitudes/${encodeURIComponent(upcoming.id)}`}
          className="group flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 transition-colors hover:border-navy-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand">
            <CalendarCheck className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-ink-900">
              Próxima cita · {formatAppointmentShort(upcoming.cita.fecha_inicio, upcoming.profesional.zona_horaria)}
            </span>
            <span className="block truncate text-[12.5px] text-ink-700">
              {upcoming.servicio.nombre ?? 'Servicio profesional'} con {upcoming.profesional.nombres} {upcoming.profesional.apellidos}
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-ink-500 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}

function RequestCard({ request }: { request: MarketplaceCompanyRequestDto }) {
  const holdExpired = isHoldExpired(request)
  const needsAction = needsCompanyAction(request)
  const when = request.cita
    ? formatAppointmentShort(request.cita.fecha_inicio, request.profesional.zona_horaria)
    : formatSlot(request.fecha_preferida, request.hora_preferida)

  return (
    <Card as="article" className="card-lift group relative overflow-hidden rounded-2xl p-0">
      {needsAction && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-amber-brand" />}
      <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:gap-6">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span
            aria-hidden="true"
            className={`grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br font-display text-[14px] font-bold text-white shadow-[var(--shadow-card)] ${avatarTone(request.profesional.id)}`}
          >
            {initials(request.profesional.nombres, request.profesional.apellidos)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-[16px] font-semibold text-ink-900">
                {request.servicio.nombre ?? 'Servicio profesional'}
              </h2>
              <StatusBadge state={request.estado} holdExpired={holdExpired} />
            </div>
            <p className="mt-0.5 truncate text-[13.5px] text-ink-700">
              {request.profesional.nombres} {request.profesional.apellidos} · {request.profesional.profesion}
            </p>
            <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[13.5px]">
              <div className="flex items-center gap-1.5">
                <CalendarClock className="size-4 text-ink-500" aria-hidden="true" />
                <dt className="sr-only">{request.cita ? 'Cita' : 'Fecha solicitada'}</dt>
                <dd className="font-medium text-ink-900">{when}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <Wallet className="size-4 text-ink-500" aria-hidden="true" />
                <dt className="sr-only">Cotización</dt>
                <dd className="num font-semibold text-ink-900">{formatMoney(request.monto_cotizado)}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="flex flex-col gap-2 md:w-60 md:shrink-0">
          <FlowProgress request={request} />
          <p
            className={`text-[13px] font-medium ${
              request.estado === 'RECHAZADA'
                ? 'text-destructive'
                : needsAction
                  ? 'text-amber-deep dark:text-amber-brand'
                  : 'text-ink-700'
            }`}
          >
            {nextStepHint(request, holdExpired)}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line bg-surface/50 px-5 py-2.5">
        <span className="text-[12.5px] text-ink-500">Creada {formatDate(request.created_at)}</span>
        <Link
          to={`/app/marketplace/solicitudes/${encodeURIComponent(request.id)}`}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[13.5px] font-semibold text-navy-700 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-white"
        >
          Ver seguimiento
          <ChevronRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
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
  const flowIndex = status === 'RECHAZADA' ? -1 : FLOW_INDEX[status]
  const requestForHint = { ...request, estado: status, resena: review }
  const needsAction = needsCompanyAction(requestForHint)
  const cita = request.cita

  return (
    <div className="flex flex-col gap-4">
      <Card as="section" className="overflow-hidden p-0" aria-labelledby="request-summary-heading">
        <div className="flex flex-wrap items-start gap-4 p-5 sm:flex-nowrap sm:p-6">
          <span
            aria-hidden="true"
            className={`grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br font-display text-[17px] font-bold text-white shadow-[var(--shadow-card)] ${avatarTone(request.profesional.id)}`}
          >
            {initials(request.profesional.nombres, request.profesional.apellidos)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 id="request-summary-heading" className="text-[22px] font-bold leading-tight text-ink-900">
                {request.servicio.nombre ?? 'Servicio profesional'}
              </h2>
              <StatusBadge state={status} holdExpired={holdExpired} />
            </div>
            <p className="mt-1 text-[14px] text-ink-700">
              {request.profesional.nombres} {request.profesional.apellidos} · {request.profesional.profesion}
            </p>
            <p className="mt-1 text-[12.5px] text-ink-500">Creada {formatDate(request.created_at)}</p>
          </div>
          <p className="w-full leading-none sm:w-auto sm:text-right">
            <span className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Cotización</span>
            <span className="num mt-1.5 block font-display text-[28px] font-bold text-ink-900">
              {formatMoney(request.monto_cotizado)}
            </span>
          </p>
        </div>

        <div className="border-t border-line bg-surface/50 px-5 py-4 sm:px-6">
          {status === 'RECHAZADA' ? (
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-destructive/12 text-destructive">
                <XCircle className="size-4.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-ink-900">{nextStepHint(requestForHint, holdExpired)}</p>
                {request.motivo_rechazo && (
                  <p className="mt-1 text-[13.5px] text-ink-700">
                    <span className="font-semibold">Motivo:</span> {request.motivo_rechazo}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <>
              <ol className="grid grid-cols-5 gap-1.5" aria-label="Progreso de la solicitud">
                {FLOW_STEPS.map((step, index) => {
                  const done = index < flowIndex
                  const current = index === flowIndex
                  return (
                    <li key={step} className="flex min-w-0 flex-col gap-2" aria-current={current ? 'step' : undefined}>
                      <span
                        className={`h-1.5 rounded-full ${done ? 'bg-emerald-brand' : current ? 'bg-navy-500' : 'bg-line'}`}
                        aria-hidden="true"
                      />
                      <span
                        className={`hidden items-center gap-1 truncate text-[12px] font-semibold sm:flex ${
                          done ? 'text-emerald-deep dark:text-emerald-brand' : current ? 'text-ink-900' : 'text-ink-500'
                        }`}
                      >
                        {done && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                        <span className="truncate">{step}</span>
                        <span className="sr-only">{done ? ' (completada)' : current ? ' (en curso)' : ' (pendiente)'}</span>
                      </span>
                    </li>
                  )
                })}
              </ol>
              <p className="mt-2 text-[12px] font-semibold text-ink-700 sm:hidden" aria-hidden="true">
                {flowIndex >= FLOW_STEPS.length
                  ? 'Recorrido completado'
                  : `Etapa ${flowIndex + 1} de ${FLOW_STEPS.length}: ${FLOW_STEPS[flowIndex]}`}
              </p>
              <p
                className={`mt-3 flex items-center gap-2 text-[13.5px] font-medium ${
                  needsAction ? 'text-amber-deep dark:text-amber-brand' : 'text-ink-700'
                }`}
              >
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-ink-900">Siguiente paso:</span> {nextStepHint(requestForHint, holdExpired)}
                </span>
              </p>
            </>
          )}
        </div>
      </Card>

      {holdExpired && (
        <p role="status" className="rounded-xl border border-amber-brand/40 bg-amber-brand/10 p-4 text-sm leading-6 text-ink-900">
          La retención venció. El horario volvió a estar disponible y esta solicitud ya no puede pagarse. Vuelve al Marketplace y elige otro horario para enviar una nueva solicitud.
        </p>
      )}

      {canContinuePayment && (
        <Card as="section" aria-labelledby="request-payment-continuation-heading" className="space-y-3 border-amber-brand/40">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-brand/15 text-amber-deep dark:text-amber-brand">
              <Wallet className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h2 id="request-payment-continuation-heading" className="text-[15px] font-semibold text-ink-900">
                Completa el pago para enviar esta solicitud
              </h2>
              {holdExpiresAt && (
                <p className="mt-0.5 text-sm text-ink-600">
                  El horario se retiene hasta {formatAppointmentDate(holdExpiresAt, request.profesional.zona_horaria)}.
                </p>
              )}
            </div>
          </div>
          {paymentSuccess && <p role="status" className="text-sm text-emerald-deep dark:text-emerald-brand">{paymentSuccess}</p>}
          {paymentError && (
            <div role="alert" className="space-y-2 text-sm text-destructive">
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
                Modo de pruebas SAFE_MOCK. No se realiza un cobro real.
              </p>
              <p className="text-sm font-semibold text-ink-900">Total: {formatMoney(paymentStatus.pago.monto)}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={paymentBusy} onClick={() => void submitPaymentEvent('payment.failed')}>
                  Simular pago rechazado (SAFE_MOCK)
                </Button>
                <Button type="button" disabled={paymentBusy} onClick={() => void submitPaymentEvent('payment.succeeded')}>
                  {paymentBusy ? 'Procesando…' : 'Simular pago aprobado (SAFE_MOCK)'}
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
            <p role="status" className="text-sm text-emerald-deep dark:text-emerald-brand">Solicitud enviada al profesional.</p>
          )}
          {paymentStatus?.pago?.estado === 'RECHAZADO' && (
            <p role="status" className="text-sm text-destructive">El pago anterior fue rechazado. Puedes volver a intentarlo mientras la retención siga vigente.</p>
          )}
          <Button type="button" variant={payment ? 'outline' : 'default'} disabled={paymentBusy} onClick={() => void startPayment()}>
            {paymentBusy ? 'Procesando…' : payment?.estado === 'RECHAZADO' ? 'Reintentar pago' : 'Continuar pago'}
          </Button>
        </Card>
      )}

      {paymentSuccess && !canContinuePayment && (
        <Card role="status" className="text-sm text-emerald-deep dark:text-emerald-brand">{paymentSuccess}</Card>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
        <Card as="section" className="overflow-hidden p-0 lg:col-span-2" aria-labelledby="request-appointment-heading">
          <div className="p-5">
            <h2 id="request-appointment-heading" className="flex items-center gap-2 text-[15px] font-semibold text-ink-900">
              <CalendarClock className="size-4.5 text-navy-600 dark:text-navy-100" aria-hidden="true" />
              Cita
            </h2>
            {cita ? (
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex items-center gap-3.5">
                  <span aria-hidden="true" className="flex w-14 shrink-0 flex-col items-center overflow-hidden rounded-xl border border-line bg-card text-center">
                    <span className="w-full bg-navy-600 py-0.5 text-[10.5px] font-bold uppercase text-white">
                      {formatMonthShort(cita.fecha_inicio, request.profesional.zona_horaria)}
                    </span>
                    <span className="num py-1 font-display text-[22px] font-bold leading-none text-ink-900">
                      {formatDayNumber(cita.fecha_inicio, request.profesional.zona_horaria)}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-ink-900 first-letter:uppercase">
                      {formatAppointmentDate(cita.fecha_inicio, request.profesional.zona_horaria)}
                    </p>
                    <p className="mt-0.5 flex flex-wrap gap-1.5 text-[12px] font-semibold">
                      <span className="rounded-full bg-emerald-brand/15 px-2 py-0.5 text-emerald-deep dark:text-emerald-brand">
                        {CITA_ESTADO[cita.estado]}
                      </span>
                      <span className="rounded-full bg-surface px-2 py-0.5 text-ink-700">{MODALIDAD[cita.modalidad]}</span>
                    </p>
                  </div>
                </div>
                {cita.ubicacion && (
                  <p className="flex items-start gap-2 text-[13.5px] text-ink-900">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-ink-500" aria-hidden="true" />
                    {cita.ubicacion}
                  </p>
                )}
                {cita.enlace_reunion?.startsWith('https://') && (
                  <a
                    href={cita.enlace_reunion}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 w-fit items-center gap-1.5 rounded-lg bg-navy-600 px-3.5 text-[13px] font-semibold text-white hover:bg-navy-700"
                  >
                    <Video className="size-4" aria-hidden="true" />
                    Abrir enlace de reunión
                  </a>
                )}
              </div>
            ) : (
              <p className="mt-2 text-[13.5px] leading-6 text-ink-600">
                La cita aparecerá aquí cuando el profesional acepte la solicitud.
              </p>
            )}
          </div>

          <section aria-labelledby="request-contact-heading" className="border-t border-line p-5">
            <h2 id="request-contact-heading" className="flex items-center gap-2 text-[15px] font-semibold text-ink-900">
              {contactReleased ? (
                <UserRound className="size-4.5 text-navy-600 dark:text-navy-100" aria-hidden="true" />
              ) : (
                <Lock className="size-4.5 text-ink-500" aria-hidden="true" />
              )}
              Contacto del profesional
            </h2>
            {contactReleased && request.contacto_profesional ? (
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div className="flex items-start gap-2">
                  <Mail className="mt-0.5 h-4 w-4 text-ink-500" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs text-ink-500">Correo</dt>
                    <dd className="break-words font-medium text-ink-900">
                      {request.contacto_profesional.correo ? (
                        <a href={`mailto:${request.contacto_profesional.correo}`} className="hover:underline">
                          {request.contacto_profesional.correo}
                        </a>
                      ) : 'No disponible'}
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-4 w-4 text-ink-500" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs text-ink-500">Teléfono</dt>
                    <dd className="font-medium text-ink-900">
                      {request.contacto_profesional.telefono ? (
                        <a href={`tel:${request.contacto_profesional.telefono.replace(/\s+/g, '')}`} className="hover:underline">
                          {request.contacto_profesional.telefono}
                        </a>
                      ) : 'No disponible'}
                    </dd>
                  </div>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-[13.5px] leading-6 text-ink-600">
                El contacto se habilitará cuando el profesional acepte y se confirme la cita.
              </p>
            )}
          </section>
        </Card>

        <Card as="section" className="sm:p-5" aria-labelledby="request-details-heading">
          <h2 id="request-details-heading" className="text-[15px] font-semibold text-ink-900">Detalles</h2>
          <dl className="mt-3 flex flex-col divide-y divide-line text-[13.5px]">
            <div className="flex items-baseline justify-between gap-3 pb-2.5">
              <dt className="text-ink-500">Fecha preferida</dt>
              <dd className="text-right font-semibold text-ink-900">
                {formatSlot(request.fecha_preferida, request.hora_preferida)}
              </dd>
            </div>
            {payment && (
              <>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-ink-500">Pago</dt>
                  <dd className="font-semibold text-ink-900">{PAGO_ESTADO[payment.estado]}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-ink-500">Total pagado</dt>
                  <dd className="num font-semibold text-ink-900">{formatMoney(payment.monto)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-ink-500">Comisión SAFE</dt>
                  <dd className="num text-right text-ink-900">
                    {formatMoney(payment.comision)} ({payment.comision_porcentaje}%)
                  </dd>
                </div>
              </>
            )}
            <div className="pt-2.5">
              <dt className="text-ink-500">Tu descripción</dt>
              <dd className="mt-1 whitespace-pre-wrap leading-6 text-ink-900">{request.descripcion}</dd>
            </div>
          </dl>
        </Card>
      </div>

      {status === 'FINALIZADA' && (
        <Card as="section" aria-labelledby="request-review-heading" className="space-y-3 sm:p-5">
          <h2 id="request-review-heading" className="flex items-center gap-2 text-[15px] font-semibold text-ink-900">
            <Star className="size-4.5 fill-amber-brand text-amber-brand" aria-hidden="true" />
            Reseña del servicio
          </h2>
          {review ? (
            <div role="status" className="space-y-1 text-sm text-ink-700">
              <p className="flex items-center gap-2">
                <StarRow value={review.calificacion} />
                <span>{review.estado === 'PUBLICADA' ? 'Publicada' : 'Oculta'}</span>
                <span className="sr-only">Tu reseña: {review.calificacion}/5</span>
              </p>
              {review.comentario && <p className="whitespace-pre-wrap">{review.comentario}</p>}
            </div>
          ) : cita?.estado === 'COMPLETADA' ? (
            <div className="space-y-3">
              <div role="radiogroup" aria-label="Calificación" className="flex gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={Number(rating) === value}
                    aria-label={`${value} de 5`}
                    onClick={() => setRating(String(value))}
                    className="grid size-10 place-items-center rounded-lg transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-brand/50"
                  >
                    <Star
                      className={`size-7 ${value <= Number(rating) ? 'fill-amber-brand text-amber-brand' : 'text-line'}`}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
              <label className="block text-sm text-ink-700" htmlFor="marketplace-review-comment">Comentario (opcional)</label>
              <textarea id="marketplace-review-comment" value={comment} maxLength={2000} onChange={(event) => setComment(event.target.value)} className="min-h-24 w-full rounded-lg border border-line bg-card p-3 text-sm text-ink-900" />
              {reviewError && <p role="alert" className="text-sm text-destructive">{reviewError}</p>}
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

function StarRow({ value }: { value: number }) {
  return (
    <span className="flex" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`size-4 ${n <= value ? 'fill-amber-brand text-amber-brand' : 'text-line'}`} />
      ))}
    </span>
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
  // Momento de la última carga del listado: referencia para saber qué citas aún no ocurren.
  const [loadedAt, setLoadedAt] = useState(0)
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
            setLoadedAt(Date.now())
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
    <div className="mx-auto w-full max-w-5xl space-y-5">
      {id ? (
        <>
          <Button
            type="button"
            variant="ghost"
            className="-ml-3 min-h-10"
            onClick={() => {
              setLoading(true)
              navigate('/app/marketplace/solicitudes')
            }}
          >
            <ArrowLeft aria-hidden="true" />
            Volver a mis solicitudes
          </Button>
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
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[28px] font-bold leading-tight text-ink-900">Mis solicitudes</h1>
              <p className="mt-1.5 text-sm text-ink-600">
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
          <div
            role="group"
            aria-label="Filtrar por estado"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&>*]:shrink-0"
          >
            {FILTERS.map((option) => {
              const active = filter === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => changeFilter(option.value)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                    active
                      ? 'border-navy-600 bg-navy-600 text-white'
                      : 'border-line bg-card text-ink-700 hover:border-ink-500'
                  }`}
                >
                  {option.value !== 'TODAS' && (
                    <span aria-hidden="true" className={`size-1.5 rounded-full ${active ? 'bg-white' : STATE_DOT[option.value]}`} />
                  )}
                  {option.label}
                </button>
              )
            })}
          </div>
          {companyContextUnavailable ? (
            <Card role="alert">No pudimos confirmar la empresa activa. Recarga para intentarlo de nuevo.</Card>
          ) : waitingForCurrentView ? (
            <div role="status" className="flex flex-col gap-3">
              <span className="sr-only">Cargando solicitudes…</span>
              {[0, 1, 2].map((n) => (
                <div key={n} aria-hidden="true" className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-5">
                  <div className="size-11 animate-pulse rounded-xl bg-surface" />
                  <div className="flex flex-1 flex-col gap-2">
                    <div className="h-4 w-1/3 animate-pulse rounded bg-surface" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
                  </div>
                  <div className="hidden h-2 w-60 animate-pulse rounded-full bg-surface md:block" />
                </div>
              ))}
            </div>
          ) : error ? (
            <Card role="alert" className="space-y-3">
              <p className="flex items-center gap-2"><CircleAlert aria-hidden="true" />{error}</p>
              <Button type="button" variant="outline" onClick={retryLoad}>
                <RefreshCw aria-hidden="true" /> Reintentar
              </Button>
            </Card>
          ) : requests.length === 0 ? (
            <div role="status" className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-12 text-center">
              <span className="mb-3 grid size-12 place-items-center rounded-full bg-navy-100 text-navy-700" aria-hidden="true">
                <Inbox className="size-5" />
              </span>
              <p className="text-[14px] font-semibold text-ink-900">
                {filter === 'TODAS'
                  ? 'Todavía no tienes solicitudes de servicios.'
                  : 'No hay solicitudes con ese estado.'}
              </p>
              {filter === 'TODAS' && (
                <Link
                  to="/app/marketplace"
                  className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white hover:bg-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
                >
                  Explorar profesionales
                </Link>
              )}
            </div>
          ) : (
            <>
              <AttentionStrip requests={requests} now={loadedAt} />
              <p className="text-[13px] text-ink-500" aria-live="polite">
                {`Solicitudes encontradas: ${total}`}
              </p>
              <div className="stagger-children flex flex-col gap-3">
                {requests.map((request) => <RequestCard key={request.id} request={request} />)}
              </div>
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
