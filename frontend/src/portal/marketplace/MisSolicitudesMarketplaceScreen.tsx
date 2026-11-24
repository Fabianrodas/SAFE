import { ArrowLeft, CalendarClock, CircleAlert, Mail, MapPin, Phone, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiRequestError, createMarketplaceCompanyReview, getMarketplaceRequest, getMarketplaceRequests } from '@/api/public'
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

const STATE_STYLE: Record<MarketplaceRequestState, string> = {
  PENDIENTE_PAGO: 'bg-surface text-ink-700',
  PAGADA: 'bg-blue-50 text-blue-800',
  ENVIADA: 'bg-amber-50 text-amber-900',
  ACEPTADA: 'bg-emerald-50 text-emerald-800',
  RECHAZADA: 'bg-red-50 text-red-800',
  CONTACTO_LIBERADO: 'bg-emerald-50 text-emerald-800',
  FINALIZADA: 'bg-emerald-50 text-emerald-800',
}

const FILTERS: { value: RequestFilter; label: string }[] = [
  { value: 'TODAS', label: 'Todos los estados' },
  ...Object.entries(STATE_LABEL).map(([value, label]) => ({
    value: value as MarketplaceRequestState,
    label,
  })),
]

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

function RequestCard({ request }: { request: MarketplaceCompanyRequestDto }) {
  const holdExpired =
    request.estado === 'PENDIENTE_PAGO' && request.hold_expira_at !== null && !request.hold_vigente
  return (
    <Card as="article" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink-900">
            {request.servicio.nombre ?? 'Servicio profesional'}
          </h2>
          <p className="mt-1 text-sm text-ink-600">
            {request.profesional.nombres} {request.profesional.apellidos} · {request.profesional.profesion}
          </p>
        </div>
        <StatusBadge state={request.estado} holdExpired={holdExpired} />
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-ink-500">Fecha solicitada</dt>
          <dd className="font-medium text-ink-800">
            {formatSlot(request.fecha_preferida, request.hora_preferida)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-500">Cotización</dt>
          <dd className="font-medium text-ink-800">{formatMoney(request.monto_cotizado)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3">
        <span className="text-xs text-ink-500">Creada {formatDate(request.created_at)}</span>
        <Link
          to={`/app/marketplace/solicitudes/${encodeURIComponent(request.id)}`}
          className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-navy-700 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          Ver seguimiento
        </Link>
      </div>
    </Card>
  )
}

function RequestDetail({ request }: { request: MarketplaceCompanyRequestDto }) {
  const contactReleased = request.contacto_profesional !== null
  const holdExpired =
    request.estado === 'PENDIENTE_PAGO' && request.hold_expira_at !== null && !request.hold_vigente
  const [rating, setRating] = useState('5')
  const [comment, setComment] = useState('')
  const [review, setReview] = useState(request.resena ?? null)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewSending, setReviewSending] = useState(false)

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
          <StatusBadge state={request.estado} holdExpired={holdExpired} />
        </div>
        {holdExpired && (
          <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">
            La retención venció. El horario volvió a estar disponible y esta solicitud ya no puede pagarse. Vuelve al Marketplace y elige otro horario para enviar una nueva solicitud.
          </p>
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
        </dl>
      </Card>

      {request.pago && (
        <Card as="section" aria-labelledby="request-payment-heading">
          <h2 id="request-payment-heading" className="text-sm font-semibold text-ink-900">
            Estado del pago
          </h2>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-500">Resultado</dt>
              <dd className="font-medium text-ink-900">{request.pago.estado}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Total</dt>
              <dd className="font-medium text-ink-900">{formatMoney(request.pago.monto)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Comisión registrada</dt>
              <dd className="font-medium text-ink-900">
                {formatMoney(request.pago.comision)} ({request.pago.comision_porcentaje}%)
              </dd>
            </div>
          </dl>
        </Card>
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
                {formatAppointmentDate(request.cita.fecha_inicio, request.profesional.zona_horaria)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Estado y modalidad</dt>
              <dd className="font-medium text-ink-900">
                {request.cita.estado} · {request.cita.modalidad}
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

      {request.estado === 'FINALIZADA' && (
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
            <RequestDetail key={detail.id} request={detail} />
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
            <Button type="button" variant="outline" onClick={retryLoad} disabled={loading}>
              <RefreshCw aria-hidden="true" /> Actualizar
            </Button>
          </header>
          <div className="max-w-xs">
            <label htmlFor="marketplace-request-state" className="mb-1.5 block text-xs font-semibold text-ink-600">
              Filtrar por estado
            </label>
            <select
              id="marketplace-request-state"
              value={filter}
              onChange={(event) => changeFilter(event.target.value as RequestFilter)}
              className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-500/40"
            >
              {FILTERS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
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
              <p className="text-xs text-ink-500" aria-live="polite">
                {`Solicitudes encontradas: ${total}`}
              </p>
              <div className="space-y-3">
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
