import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import type { CompanyOnboardingPlanCode } from '@/api/public'
import { PLANES_INICIO_MOCK } from '@/portal/onboarding/planes-mock'
import { ArrowUpRight, Building2, Calculator, CalendarDays, Check, CreditCard, Crown, FlaskConical, Headset, Receipt, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatUSD } from '@/portal/financiero/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { listarIndicadores } from '@/portal/financiero/calculo'
import { Card } from '@/portal/components/Card'
import { Badge } from '@/portal/components/Badge'
import { PREGUNTAS_PLAN, planPorCodigo } from './catalogo'
import { estadisticasDeUso } from './calculo'
import { TarjetaVisual } from './TarjetaVisual'
import { usePlanCatalog } from './usePlanCatalog'
import { useUsoDelPlan } from './useUsoDelPlan'
import { useMySubscription } from './useMySubscription'
import { PlanBillingNotice } from './PlanBillingNotice'
import {
  cancelScheduledSubscriptionPlan,
  createCheckoutIntent,
  getPaymentMethods,
  type PaymentMethod,
} from '@/api/public'

const TOTAL_INDICADORES_MVP = listarIndicadores().length

/** Días que faltan hasta una fecha AAAA-MM-DD, contados en el calendario local. */
function diasHasta(fecha: string): number | null {
  const [anio, mes, dia] = fecha.slice(0, 10).split('-').map(Number)
  if (!anio || !mes || !dia) return null
  const hoy = new Date()
  const inicioHoy = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  return Math.round((Date.UTC(anio, mes - 1, dia) - inicioHoy) / 86_400_000)
}

function textoDias(dias: number): string {
  if (dias === 0) return 'hoy'
  if (dias === 1) return 'mañana'
  if (dias > 1) return `en ${dias} días`
  return `hace ${Math.abs(dias)} ${dias === -1 ? 'día' : 'días'}`
}

const ALERTA = 'rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive'

export function PlanScreen() {
  const { user } = useAuth()
  const planSimulado = user?.role === 'EMPRESA' ? user.onboardingPlanCode : undefined
  if (planSimulado) return <PlanSimuladoScreen codigo={planSimulado} />
  return <PlanScreenConSuscripcion />
}

function PlanSimuladoScreen({ codigo }: { codigo: CompanyOnboardingPlanCode }) {
  const navigate = useNavigate()
  const plan = PLANES_INICIO_MOCK.find((item) => item.codigo === codigo)
  return (
    <section className="mx-auto w-full max-w-4xl space-y-5" aria-labelledby="plan-simulado-title">
      <div>
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-emerald-700">Plan de inicio</p>
        <h1 id="plan-simulado-title" className="mt-2 text-3xl font-bold text-ink-900">Tu plan seleccionado</h1>
      </div>
      <Card as="section" className="space-y-4 p-6">
        <h2 className="text-xl font-bold text-ink-900">Plan {plan?.nombre ?? codigo}</h2>
        <p className="text-3xl font-bold text-ink-900">${plan?.precio ?? 0}<span className="text-sm font-medium text-ink-600"> / mes de muestra</span></p>
        <p className="text-sm leading-relaxed text-ink-700">La compra que hiciste fue simulada. No hay cobros, renovaciones ni métodos de pago reales asociados a este plan.</p>
        <div className="rounded-xl border border-emerald-brand/30 bg-emerald-brand/10 p-4">
          <h3 className="font-semibold text-ink-900">Todos los módulos de Empresa están habilitados</h3>
          <p className="mt-1 text-sm text-ink-700">Puedes usar estados financieros, indicadores, obligaciones, simulador, Marketplace, tutoriales, notificaciones y la información de tu empresa.</p>
        </div>
        <button type="button" onClick={() => navigate('/app/dashboard')} className="min-h-11 rounded-lg bg-navy-700 px-4 font-semibold text-white hover:bg-navy-800">Volver al dashboard</button>
      </Card>
    </section>
  )
}

function PlanScreenConSuscripcion() {
  const navigate = useNavigate()
  const [cancellingPlanChange, setCancellingPlanChange] = useState(false)
  const [planChangeError, setPlanChangeError] = useState(false)
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<PaymentMethod | null>(null)
  const [paymentMethodError, setPaymentMethodError] = useState(false)
  const [checkoutBusy, setCheckoutBusy] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [checkoutReference, setCheckoutReference] = useState('')
  const checkoutKey = useRef<string | null>(null)
  const { planes: planesActualizados, loading: planesCargando, error: planesError } = usePlanCatalog()
  const { subscription, error: subscriptionError, billingMode, reload: reloadSubscription } = useMySubscription()
  const {
    planActivoCodigo,
    empresaActiva,
    registrosFinancieros,
    obligacionesEmpresa,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
    empresas,
  } = usePortalData()
  const usoReal = useUsoDelPlan(
    empresaActiva.id,
    !isReadOnlyTour && !companyContextLoading && !companyContextUnavailable,
  )

  const codigoPlanActual = subscription?.plan.codigo ?? planActivoCodigo
  const planConfigurado = planesActualizados.find((item) => item.codigo === codigoPlanActual)
  const planFallback = planPorCodigo(codigoPlanActual)
  const plan = planConfigurado ?? {
    ...planFallback,
    nombre: subscription?.plan.nombre ?? planFallback.nombre,
    precio: Number(subscription?.plan.precio_mensual ?? 0),
  }
  const suscripcionCancelada = subscription?.estado === 'CANCELADA' || subscription?.estado === 'VENCIDA'
  useEffect(() => {
    if (!subscription) return
    let active = true
    getPaymentMethods().then((methods) => {
      if (active) {
        setDefaultPaymentMethod(methods.find((method) => method.predeterminado) ?? null)
        setPaymentMethodError(false)
      }
    }).catch(() => {
      if (active) setPaymentMethodError(true)
    })
    return () => { active = false }
  }, [subscription])

  const metodoPredeterminado = defaultPaymentMethod
  const modulosPlan = [
    ['EMPRESAS', 'Empresas'],
    ['FINANZAS', 'Estados financieros'],
    ['OBLIGACIONES', 'Obligaciones tributarias'],
    ['SIMULADOR', 'Simulador'],
    ['MARKETPLACE', 'Marketplace de profesionales'],
    ['TUTORIALES', 'Tutoriales'],
    ['NOTIFICACIONES', 'Notificaciones'],
    ['SUSCRIPCIONES', 'Suscripciones'],
  ] as const
  const modulos = modulosPlan.map(([code, nombre]) => ({
    nombre,
    incluido: ('moduleCodes' in plan ? plan.moduleCodes : []).includes(code),
  }))

  // En Tour se muestran los datos de demostración; con una empresa real, los del servidor.
  const registrosTour = registrosFinancieros[empresaActiva.id] ?? []
  const registros = usoReal?.registros ?? (isReadOnlyTour ? registrosTour.length : 0)
  const vigentes = usoReal?.vigentes ?? (isReadOnlyTour ? registrosTour.filter((r) => r.estado === 'VIGENTE').length : 0)
  const obligaciones = obligacionesEmpresa[empresaActiva.id] ?? []
  const stats = estadisticasDeUso({
    registrosFinancieros: registros,
    indicadoresCalculados: TOTAL_INDICADORES_MVP * vigentes,
    diagnosticosGenerados: vigentes,
    vencimientosCalendarizados: obligaciones.length,
  })

  const limiteEmpresas = planConfigurado?.limiteEmpresas ?? null
  const empresasUsadas = empresas.length
  const renovacion = subscription?.proxima_renovacion ?? null
  const diasRenovacion = renovacion ? diasHasta(renovacion) : null
  const precioMensual = Number(subscription?.plan.precio_mensual ?? plan.precio)
  const incluidos = modulos.filter((m) => m.incluido)
  const noIncluidos = modulos.filter((m) => !m.incluido)

  const STAT_ICON: Record<string, typeof Calculator> = {
    'Periodos financieros procesados': Receipt,
    'Indicadores calculados por SAFE': Calculator,
    'Diagnósticos generados': FlaskConical,
    'Vencimientos calendarizados': ShieldCheck,
  }

  if (billingMode === 'NO_SUBSCRIPTION') {
    return (
      <section className="mx-auto w-full max-w-4xl space-y-5" aria-labelledby="plan-title">
        <div>
          <h1 id="plan-title" className="text-[28px] font-bold leading-tight text-ink-900">Mi plan</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">Estado de plan y facturación de esta cuenta.</p>
        </div>
        <PlanBillingNotice mode="NO_SUBSCRIPTION" />
      </section>
    )
  }
  if (billingMode === 'LOADING') {
    return <p role="status" className="p-6 text-sm text-ink-600">Consultando el estado de tu plan…</p>
  }
  if (billingMode === 'ERROR') {
    return (
      <div className="space-y-4">
        <h1 className="text-[28px] font-bold leading-tight text-ink-900">Mi plan</h1>
        <p role="alert" className={ALERTA}>No pudimos cargar el estado de tu suscripción.</p>
        <Button variant="outline" onClick={() => void reloadSubscription()}>Reintentar</Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold leading-tight text-ink-900">Mi plan</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Revisa tu plan, tu próxima renovación y tus pagos.
        </p>
      </div>
      {planesError && <p role="status" className={ALERTA}>No pudimos actualizar el catálogo de planes.</p>}
      {planesCargando && <p role="status" className="text-sm text-ink-500">Cargando el catálogo vigente…</p>}
      {subscriptionError && <p role="alert" className={ALERTA}>No pudimos cargar el estado de tu suscripción. <button type="button" className="underline" onClick={() => void reloadSubscription()}>Reintentar</button></p>}
      {paymentMethodError && <p role="alert" className={ALERTA}>No pudimos cargar tu método de pago. <button type="button" className="underline" onClick={() => void getPaymentMethods().then((methods) => { setDefaultPaymentMethod(methods.find((method) => method.predeterminado) ?? null); setPaymentMethodError(false) }).catch(() => setPaymentMethodError(true))}>Reintentar</button></p>}

      {subscription?.estado === 'VENCIDA' && (
        <section className="rounded-xl border border-amber-brand/40 bg-amber-brand/10 p-4" aria-label="Renovación de plan">
          <h2 className="font-semibold text-amber-deep dark:text-amber-brand">Renueva tu plan</h2>
          <p className="mt-1 text-sm text-ink-700">
            El servidor calculará el importe vigente y activará el periodo cuando confirme el pago.
          </p>
          {checkoutError && <p role="alert" className="mt-2 text-sm text-destructive">{checkoutError}</p>}
          {checkoutReference && <p role="status" className="mt-2 text-sm text-emerald-deep">Intento {checkoutReference} registrado como pendiente. La confirmación aparecerá en el historial.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              disabled={checkoutBusy || Boolean(checkoutReference)}
              onClick={async () => {
                if (!subscription) return
                setCheckoutBusy(true)
                setCheckoutError('')
                checkoutKey.current ??= crypto.randomUUID()
                try {
                  const payment = await createCheckoutIntent(
                    subscription.proximo_plan?.codigo ?? subscription.plan.codigo,
                    checkoutKey.current,
                  )
                  setCheckoutReference(payment.referencia)
                } catch (error) {
                  setCheckoutError(error instanceof Error ? error.message : 'No pudimos iniciar la renovación.')
                } finally {
                  setCheckoutBusy(false)
                }
              }}
            >
              {checkoutBusy ? 'Registrando…' : 'Solicitar renovación'}
            </Button>
            {!metodoPredeterminado && (
              <Button variant="outline" onClick={() => navigate('/app/plan/metodos-pago')}>
                Agregar método de pago
              </Button>
            )}
            {checkoutReference && (
              <Button variant="outline" onClick={() => navigate('/app/plan/historial-pagos')}>
                Ver historial de pagos
              </Button>
            )}
          </div>
        </section>
      )}

      <Card as="section" aria-labelledby="plan-actual" className="overflow-hidden rounded-2xl p-0">
        <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr]">
          <div className="flex flex-col justify-between gap-4 p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-navy-600 text-white">
                <Crown className="size-5.5" aria-hidden="true" />
              </span>
              <div>
                <Badge
                  size="xs"
                  className={`font-bold uppercase tracking-wide ${suscripcionCancelada ? 'bg-surface text-ink-500' : 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'}`}
                >
                  {suscripcionCancelada ? subscription?.estado : subscription?.estado ?? 'Sincronizando'}
                </Badge>
                <h2 id="plan-actual" className="mt-1 text-xl font-bold leading-tight text-ink-900">{plan.nombre}</h2>
              </div>
            </div>
            <p className="flex items-baseline gap-1.5">
              <span className="num font-display text-[40px] font-bold leading-none tracking-tight text-ink-900">
                {formatUSD(precioMensual)}
              </span>
              <span className="text-[15px] font-medium text-ink-500">/ mes</span>
            </p>
            {!suscripcionCancelada && renovacion && (
              <p className="flex items-start gap-2 rounded-lg bg-surface px-3 py-2.5 text-[13px] leading-relaxed text-ink-700">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
                <span>
                  Se renueva automáticamente el <span className="font-semibold text-ink-900">{formatFecha(renovacion)}</span>
                  {metodoPredeterminado ? <> con {metodoPredeterminado.marca} terminada en {metodoPredeterminado.ultimosCuatro}</> : null}.
                </span>
              </p>
            )}
          </div>

          <dl className="flex flex-col divide-y divide-line border-t border-line bg-surface/50 lg:border-l lg:border-t-0">
            <div className="flex items-center gap-3 px-6 py-4">
              <CalendarDays className="size-5 shrink-0 text-ink-500" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">Próxima renovación</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-900">
                  {renovacion ? formatFecha(renovacion) : '—'}
                  {diasRenovacion !== null && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${
                        diasRenovacion < 0
                          ? 'bg-destructive/12 text-destructive'
                          : diasRenovacion <= 7
                            ? 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
                            : 'bg-navy-500/12 text-navy-600'
                      }`}
                    >
                      {textoDias(diasRenovacion)}
                    </span>
                  )}
                </dd>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
              {metodoPredeterminado ? (
                <div className="w-40 shrink-0">
                  <TarjetaVisual metodo={metodoPredeterminado} compacta />
                </div>
              ) : (
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface text-ink-500" aria-hidden="true">
                  <CreditCard className="size-5" />
                </span>
              )}
              <div className="flex min-w-[9.5rem] flex-1 flex-col gap-1">
                <dt className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">Método de pago</dt>
                <dd className="text-[14px] font-semibold text-ink-900">
                  {metodoPredeterminado
                    ? `${metodoPredeterminado.marca} terminada en ${metodoPredeterminado.ultimosCuatro}`
                    : 'Sin método de pago registrado'}
                </dd>
                <button
                  type="button"
                  onClick={() => navigate('/app/plan/metodos-pago')}
                  className="mt-1 inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] font-semibold text-navy-700 transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-white"
                >
                  <CreditCard className="size-3.5" aria-hidden="true" />
                  {metodoPredeterminado ? 'Actualizar tarjeta' : 'Agregar tarjeta'}
                </button>
              </div>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-6 py-4">
          <Button onClick={() => navigate('/app/plan/suscripcion')} className="bg-navy-600 text-white hover:bg-navy-700">
            Administrar suscripción
          </Button>
          <Button variant="outline" onClick={() => navigate('/app/plan/cambiar')}>
            <ArrowUpRight className="size-4" aria-hidden="true" />
            Cambiar plan
          </Button>
          <Button variant="ghost" onClick={() => navigate('/app/plan/historial-pagos')} className="sm:ml-auto">
            <Receipt className="size-4" aria-hidden="true" />
            Historial de pagos
          </Button>
        </div>
      </Card>
      {planChangeError && <p role="alert" className={ALERTA}>No pudimos deshacer el cambio de plan. Intenta nuevamente.</p>}
      {subscription?.proximo_plan && (
        <div className="flex flex-col gap-3 rounded-lg border border-navy-500/30 bg-navy-500/10 p-3 text-sm text-ink-900 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Cambio a {subscription.proximo_plan.nombre} programado para el{' '}
            {subscription.cambio_plan_efectivo_en ? formatFecha(subscription.cambio_plan_efectivo_en) : 'siguiente ciclo'}.
          </p>
          <Button
            variant="outline"
            disabled={cancellingPlanChange}
            onClick={async () => {
              setCancellingPlanChange(true)
              setPlanChangeError(false)
              try {
                const updated = await cancelScheduledSubscriptionPlan()
                await reloadSubscription()
                if (updated.proximo_plan) setPlanChangeError(true)
              } catch {
                setPlanChangeError(true)
              } finally {
                setCancellingPlanChange(false)
              }
            }}
          >
            {cancellingPlanChange ? 'Deshaciendo…' : 'Deshacer cambio'}
          </Button>
        </div>
      )}

      <Card as="section" padding="lg" aria-labelledby="plan-incluye" className="rounded-2xl">
        <h2 id="plan-incluye" className="text-lg font-semibold text-ink-900">Qué incluye tu plan</h2>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
          <div className="flex flex-col gap-5">
            <ul className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
              {plan.beneficios.map((b) => (
                <li key={b} className="flex items-start gap-2.5 text-[14px] leading-snug text-ink-700">
                  <span className="mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full bg-emerald-brand/15">
                    <Check className="size-3 text-emerald-deep dark:text-emerald-brand" strokeWidth={3} aria-hidden="true" />
                  </span>
                  {b}
                </li>
              ))}
            </ul>
            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">Módulos</h3>
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Módulos del plan">
                {incluidos.map((m) => (
                  <li key={m.nombre} className="inline-flex items-center gap-1 rounded-full bg-navy-100 px-2.5 py-1 text-[12.5px] font-semibold text-navy-700">
                    <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                    {m.nombre}
                    <span className="sr-only">: incluido</span>
                  </li>
                ))}
                {noIncluidos.map((m) => (
                  <li key={m.nombre} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-1 text-[12.5px] font-medium text-ink-500">
                    <X className="size-3" aria-hidden="true" />
                    {m.nombre}
                    <span className="sr-only">: no incluido</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <dl className="flex flex-col gap-4 rounded-xl bg-surface p-4">
            <div>
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-[13.5px] text-ink-700">
                  <Building2 className="size-4 text-ink-500" aria-hidden="true" />
                  Empresas
                </dt>
                <dd className="num text-[14px] font-semibold text-ink-900">
                  {limiteEmpresas ? `${empresasUsadas} de ${limiteEmpresas}` : plan.empresas}
                </dd>
              </div>
              {limiteEmpresas ? (
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
                  role="progressbar"
                  aria-label="Empresas usadas"
                  aria-valuemin={0}
                  aria-valuemax={limiteEmpresas}
                  aria-valuenow={Math.min(empresasUsadas, limiteEmpresas)}
                >
                  <div
                    className={`h-full rounded-full ${empresasUsadas >= limiteEmpresas ? 'bg-amber-brand' : 'bg-navy-500'}`}
                    style={{ width: `${Math.min(100, (empresasUsadas / limiteEmpresas) * 100)}%` }}
                  />
                </div>
              ) : null}
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-[13.5px] text-ink-700">
                <FlaskConical className="size-4 text-ink-500" aria-hidden="true" />
                Simulaciones
              </dt>
              <dd className="text-right text-[14px] font-semibold text-ink-900">{plan.simulaciones}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-[13.5px] text-ink-700">
                <Headset className="size-4 text-ink-500" aria-hidden="true" />
                Soporte
              </dt>
              <dd className="text-right text-[14px] font-semibold text-ink-900">{plan.soporte}</dd>
            </div>
          </dl>
        </div>
      </Card>

      <section>
        <h2 className="text-lg font-semibold text-ink-900">Estadísticas de uso</h2>
        <div className="mt-3 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          {stats.map((s) => {
            const StatIcon = STAT_ICON[s.titulo] ?? Calculator
            return (
              <Card
                key={s.titulo}
                className="flex min-h-[110px] flex-col justify-center gap-2"
              >
                <div className="flex items-center gap-2.5">
                  <StatIcon className="h-6 w-6 shrink-0 text-navy-600" aria-hidden="true" />
                  <span className="num font-display text-3xl font-bold text-ink-900">{s.valor}</span>
                </div>
                <p className="text-[12.5px] font-semibold leading-tight text-ink-500">{s.titulo}</p>
              </Card>
            )
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <h2 className="border-b border-line px-4.5 py-4 text-base font-semibold text-ink-900">
          Preguntas frecuentes
        </h2>
        <Accordion type="single" collapsible className="px-4.5">
          {PREGUNTAS_PLAN.map((f) => (
            <AccordionItem key={f.pregunta} value={f.pregunta}>
              <AccordionTrigger className="text-left text-sm font-medium text-ink-900">
                {f.pregunta}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-ink-700">{f.respuesta}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </div>
  )
}
