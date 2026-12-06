import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Check, ChevronDown, Copy, CreditCard, Receipt, RotateCcw, TriangleAlert } from 'lucide-react'
import {
  ApiRequestError,
  getMyPayments,
  getMySubscription,
  getPaymentMethods,
  type MySubscription,
  type PaymentMethod,
} from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatUSD } from '@/portal/financiero/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { Card } from '@/portal/components/Card'
import { planPorCodigo } from './catalogo'
import { paginarPagos } from './calculo'
import { TarjetaVisual } from './TarjetaVisual'
import { Migas } from '@/portal/components/Migas'

type EstadoPago = ReturnType<typeof mapPaymentHistory>[number]['estado']

const ESTADO: Record<EstadoPago, { etiqueta: string; chip: string; punto: string }> = {
  PAGADO: {
    etiqueta: 'Pagado',
    chip: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
    punto: 'bg-emerald-brand',
  },
  PENDIENTE: {
    etiqueta: 'Pendiente',
    chip: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
    punto: 'bg-amber-brand',
  },
  RECHAZADO: { etiqueta: 'Rechazado', chip: 'bg-destructive/12 text-destructive', punto: 'bg-destructive' },
  REEMBOLSADO: { etiqueta: 'Reembolsado', chip: 'bg-navy-500/12 text-navy-600', punto: 'bg-navy-500' },
}

function diasHasta(fecha: string): number | null {
  const [anio, mes, dia] = fecha.slice(0, 10).split('-').map(Number)
  if (!anio || !mes || !dia) return null
  const hoy = new Date()
  return Math.round((Date.UTC(anio, mes - 1, dia) - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86_400_000)
}

function esPrueba(proveedor: string): boolean {
  return proveedor === 'SAFE_MOCK' || proveedor === 'Gateway mock SAFE'
}

export function HistorialPagosScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const planSimulado = user?.role === 'EMPRESA' ? user.onboardingPlanCode : undefined
  const { planActivoCodigo } = usePortalData()
  const plan = planPorCodigo(planActivoCodigo)
  const [historialPagos, setHistorialPagos] = useState<ReturnType<typeof mapPaymentHistory>>([])
  const [subscription, setSubscription] = useState<MySubscription | null>(null)
  const [metodo, setMetodo] = useState<PaymentMethod | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [pagina, setPagina] = useState(1)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)

  const loadPayments = useCallback(async () => {
    let currentSubscription: MySubscription | null = null
    try {
      const [payments, loadedSubscription] = await Promise.all([
        getMyPayments(),
        planSimulado
          ? Promise.resolve(null)
          : getMySubscription().catch((cause: unknown) => {
            if (cause instanceof ApiRequestError && cause.code === 'SUBSCRIPTION_NOT_FOUND') return null
            throw cause
          }),
      ])
      currentSubscription = loadedSubscription
      setHistorialPagos(mapPaymentHistory(payments))
      setSubscription(currentSubscription)
      setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
    // La tarjeta se lee del servidor (no del estado local del portal) para mostrar la real.
    if (
      planSimulado ||
      !currentSubscription ||
      !currentSubscription.renovacion_automatica ||
      !currentSubscription.proxima_renovacion
    ) {
      setMetodo(null)
    } else {
      getPaymentMethods()
        .then((methods) => setMetodo(methods.find((m) => m.predeterminado) ?? null))
        .catch(() => setMetodo(null))
    }
  }, [planSimulado])

  // The initial request synchronizes this view with persisted server data.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadPayments() }, [loadPayments])

  const { items, totalPaginas, pagina: paginaActual } = paginarPagos({
    pagos: historialPagos,
    paginaSolicitada: pagina,
  })

  // El primer pago de cada página aparece desplegado por defecto, para que el
  // usuario intuya que las filas son interactivas.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAbierto(items[0]?.id ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginaActual])

  const cobranzaProgramada = Boolean(
    subscription &&
    ['PRUEBA', 'ACTIVA'].includes(subscription.estado) &&
    subscription.renovacion_automatica &&
    subscription.proxima_renovacion,
  )
  const montoProximo = cobranzaProgramada
    ? Number(subscription?.proximo_plan?.precio_mensual ?? subscription?.plan.precio_mensual)
    : null
  const proximaFecha = cobranzaProgramada ? subscription?.proxima_renovacion ?? null : null
  const dias = proximaFecha ? diasHasta(proximaFecha) : null
  const anioActual = String(new Date().getFullYear())
  const pagadosAnio = historialPagos.filter((p) => p.estado === 'PAGADO' && p.fecha.startsWith(anioActual))
  const totalAnio = pagadosAnio.reduce((suma, p) => suma + p.monto, 0)
  const ultimoPagado = historialPagos.filter((p) => p.estado === 'PAGADO').sort((a, b) => b.fecha.localeCompare(a.fecha))[0]

  const copiarReferencia = async (id: string, referencia: string) => {
    try {
      await navigator.clipboard.writeText(referencia)
      setCopiado(id)
      window.setTimeout(() => setCopiado(null), 1800)
    } catch {
      setCopiado(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Historial de pagos" to="/app/plan" />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight text-ink-900">Historial de pagos</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">Los cobros de tu suscripción, su estado y sus comprobantes.</p>
      </div>

      {planSimulado && (
        <section className="rounded-xl border border-emerald-brand/30 bg-emerald-brand/10 p-4" aria-label="Plan simulado">
          <h2 className="font-semibold text-ink-900">Plan {plan.nombre} · inicio simulado</h2>
          <p className="mt-1 text-sm text-ink-700">La compra fue simulada: no hay cobros, renovaciones ni métodos de pago reales asociados. Este historial mostrará pagos solo cuando exista una suscripción facturable.</p>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card as="section" aria-labelledby="proximo-pago" className="flex flex-wrap items-center gap-5 rounded-2xl p-5">
          {metodo ? (
            <div className="w-56 shrink-0">
              <TarjetaVisual metodo={metodo} />
            </div>
          ) : (
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface text-ink-500" aria-hidden="true">
              <CreditCard className="size-5" />
            </span>
          )}
          <div className="flex min-w-[12rem] flex-1 flex-col gap-2">
            <p id="proximo-pago" className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-500">Tu próximo pago</p>
            {montoProximo !== null ? (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="num font-display text-[32px] font-bold leading-none text-ink-900">{formatUSD(montoProximo)}</span>
                <span className="text-[14px] text-ink-700">el {formatFecha(proximaFecha!)}</span>
              </p>
            ) : (
              <p className="text-[14px] text-ink-700">No hay una renovación programada.</p>
            )}
            {dias !== null && dias >= 0 && (
              <span className="w-fit rounded-full bg-navy-500/12 px-2.5 py-0.5 text-[12px] font-semibold text-navy-600">
                {dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : `En ${dias} días`}
              </span>
            )}
            {cobranzaProgramada && (
              <>
                <p className="text-[13px] text-ink-500">
                  {metodo ? `Se cobrará a ${metodo.marca} terminada en ${metodo.ultimosCuatro}.` : 'Agrega una tarjeta para el próximo cobro.'}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/app/plan/metodos-pago')}
                  className="inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-navy-600 hover:underline"
                >
                  Cambiar método de pago
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </Card>

        <Card as="section" aria-label="Resumen de pagos" className="grid grid-cols-2 gap-3 rounded-2xl p-5">
          <div className="col-span-2 flex flex-col gap-1">
            <span className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-500">Pagado en {anioActual}</span>
            <span className="num font-display text-[28px] font-bold leading-none text-ink-900">{formatUSD(totalAnio)}</span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl bg-surface p-3">
            <span className="text-[12px] text-ink-500">Pagos aprobados</span>
            <span className="num text-[18px] font-semibold text-ink-900">{pagadosAnio.length}</span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl bg-surface p-3">
            <span className="text-[12px] text-ink-500">Último pago</span>
            <span className="text-[14px] font-semibold text-ink-900">{ultimoPagado ? formatFecha(ultimoPagado.fecha) : '—'}</span>
          </div>
        </Card>
      </div>

      {loading && <p role="status" className="text-sm text-ink-500">Cargando pagos…</p>}
      {loadError && (
        <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <TriangleAlert className="size-4" aria-hidden="true" />
          No pudimos cargar el historial de pagos.
          <button type="button" className="inline-flex items-center gap-1 font-semibold underline" onClick={() => { setLoading(true); setLoadError(false); void loadPayments() }}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </p>
      )}

      {items.length === 0 ? (
        !loading && !loadError && (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-12 text-center">
            <span className="mb-3 grid size-12 place-items-center rounded-full bg-navy-100 text-navy-700" aria-hidden="true">
              <Receipt className="size-5" />
            </span>
            <p className="text-[14px] font-semibold text-ink-900">Sin pagos registrados.</p>
            <p className="mt-1 text-[13px] text-ink-500">Tus cobros aparecerán aquí después de la primera renovación.</p>
          </div>
        )
      ) : (
        <section aria-labelledby="movimientos" className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="flex items-baseline justify-between gap-2 border-b border-line px-5 py-3.5">
            <h2 id="movimientos" className="text-[16px] font-semibold text-ink-900">Movimientos</h2>
            <span className="text-[12.5px] text-ink-500">{historialPagos.length} {historialPagos.length === 1 ? 'pago' : 'pagos'}</span>
          </div>
          <ul className="divide-y divide-line">
            {items.map((pago) => {
              const expandido = abierto === pago.id
              const estado = ESTADO[pago.estado]
              return (
                <li key={pago.id}>
                  <button
                    type="button"
                    onClick={() => setAbierto(expandido ? null : pago.id)}
                    aria-expanded={expandido}
                    className="flex min-h-16 w-full items-center gap-3.5 px-5 py-3 text-left transition-colors hover:bg-surface/60"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-ink-700" aria-hidden="true">
                      <Receipt className="size-4.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="num block text-[14px] font-semibold text-ink-900">{formatFecha(pago.fecha)}</span>
                      <span className="block truncate text-[12.5px] text-ink-500">
                        {pago.planNombre}{esPrueba(pago.proveedor) ? ' · pago de prueba' : ''}
                      </span>
                    </span>
                    <span className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold sm:inline-flex ${estado.chip}`}>
                      <span className={`size-1.5 rounded-full ${estado.punto}`} aria-hidden="true" />
                      {estado.etiqueta}
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className="num text-[15px] font-bold text-ink-900">{formatUSD(pago.monto)}</span>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold sm:hidden ${estado.chip}`} aria-hidden="true">
                        {estado.etiqueta}
                      </span>
                    </span>
                    <ChevronDown
                      className={`size-4 shrink-0 text-ink-500 transition-transform duration-200 ${expandido ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {expandido && (
                    <dl className="animate-safe-step mx-5 mb-4 grid grid-cols-1 gap-3 rounded-xl bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.7fr_0.7fr_1fr]">
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Proveedor</dt>
                        <dd className="mt-0.5 text-[13.5px] text-ink-900">{esPrueba(pago.proveedor) ? 'Pago de prueba (sin cobro real)' : pago.proveedor}</dd>
                      </div>
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Referencia</dt>
                        <dd className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-ink-900">
                          <span className="num truncate">{pago.referencia}</span>
                          <button
                            type="button"
                            onClick={() => void copiarReferencia(pago.id, pago.referencia)}
                            aria-label={copiado === pago.id ? 'Referencia copiada' : 'Copiar referencia'}
                            className="grid size-7 shrink-0 place-items-center rounded-md text-ink-500 hover:bg-card"
                          >
                            {copiado === pago.id
                              ? <Check className="size-3.5 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
                              : <Copy className="size-3.5" aria-hidden="true" />}
                          </button>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Factura</dt>
                        <dd className="mt-0.5 text-[13.5px] text-ink-900">{pago.factura ?? 'Sin factura'}</dd>
                      </div>
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Plan relacionado</dt>
                        <dd className="mt-0.5 text-[13.5px] text-ink-900">{pago.planNombre}</dd>
                      </div>
                      {pago.mensaje && (
                        <div className="sm:col-span-2 lg:col-span-4">
                          <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Mensaje</dt>
                          <dd className="mt-0.5 text-[13.5px] text-ink-700">{pago.mensaje}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {totalPaginas > 1 && (
        <div className="flex justify-center gap-1.5">
          {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPagina(n)}
              aria-current={n === paginaActual ? 'page' : undefined}
              className={`num grid h-9.5 min-w-9.5 place-items-center rounded-lg text-[12.5px] font-semibold ${
                n === paginaActual
                  ? 'bg-navy-600 text-white'
                  : 'border border-line bg-card text-ink-700 hover:bg-surface'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function mapPaymentHistory(payments: Awaited<ReturnType<typeof getMyPayments>>) {
  return payments.map((payment) => ({
    id: payment.id,
    fecha: payment.fecha_intento.slice(0, 10),
    monto: Number(payment.monto),
    estado: payment.estado === 'APROBADO' ? 'PAGADO' as const : payment.estado,
    proveedor: payment.proveedor,
    referencia: payment.referencia,
    factura: payment.factura,
    mensaje: payment.mensaje,
    planNombre: payment.plan_nombre,
    createdAt: payment.fecha_intento,
  }))
}
