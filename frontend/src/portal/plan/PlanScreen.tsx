import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calculator, CalendarDays, Check, CreditCard, Crown, Receipt, ShieldCheck, Tag, Trophy } from 'lucide-react'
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
import { formatExpiracion } from './formato'
import { usePlanCatalog } from './usePlanCatalog'
import { useUsoDelPlan } from './useUsoDelPlan'
import { useMySubscription } from './useMySubscription'
import { UsoYPagos } from './UsoYPagos'
import {
  cancelScheduledSubscriptionPlan,
  createCheckoutIntent,
  getPaymentMethods,
  type PaymentMethod,
} from '@/api/public'

const TOTAL_INDICADORES_MVP = listarIndicadores().length

export function PlanScreen() {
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
  const { subscription, error: subscriptionError, reload: reloadSubscription } = useMySubscription()
  const {
    planActivoCodigo,
    empresaActiva,
    empresas,
    registrosFinancieros,
    obligacionesEmpresa,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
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
  }, [])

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

  const STAT_ICON: Record<string, typeof Calculator> = {
    'Periodos financieros procesados': Receipt,
    'Indicadores calculados por SAFE': Calculator,
    'Diagnósticos generados': ShieldCheck,
    'Vencimientos calendarizados': CalendarDays,
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink-900">Mi plan</h1>
        <p className="mt-1.5 text-sm text-ink-700">
          Tu suscripción es una función de cuenta: se administra igual con o sin empresas registradas.
        </p>
      </div>
      {planesError && <p role="status" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">No pudimos actualizar el catálogo de planes.</p>}
      {planesCargando && <p role="status" className="text-sm text-ink-500">Cargando el catálogo vigente…</p>}
      {subscriptionError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">No pudimos cargar el estado de tu suscripción. <button type="button" className="underline" onClick={() => void reloadSubscription()}>Reintentar</button></p>}
      {paymentMethodError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">No pudimos cargar tu método de pago. <button type="button" className="underline" onClick={() => void getPaymentMethods().then((methods) => { setDefaultPaymentMethod(methods.find((method) => method.predeterminado) ?? null); setPaymentMethodError(false) }).catch(() => setPaymentMethodError(true))}>Reintentar</button></p>}

      {subscription?.estado === 'VENCIDA' && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="Renovación de plan">
          <h2 className="font-semibold text-amber-deep">Renueva tu plan</h2>
          <p className="mt-1 text-sm text-ink-700">
            El servidor calculará el importe vigente y activará el periodo cuando confirme el pago.
          </p>
          {checkoutError && <p role="alert" className="mt-2 text-sm text-rose-800">{checkoutError}</p>}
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

      <section className="flex flex-col gap-4 rounded-xl border border-line bg-card p-5 sm:flex-row sm:items-stretch">
        <div className="flex flex-1 items-start gap-3.5">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-navy-100 text-navy-700">
            <Crown className="h-6.5 w-6.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <Badge
              size="xs"
              className={`font-bold uppercase tracking-wide ${suscripcionCancelada ? 'bg-surface text-ink-500' : 'bg-emerald-soft text-emerald-deep'}`}
            >
              {suscripcionCancelada ? subscription?.estado : subscription?.estado ?? 'Sincronizando'}
            </Badge>
            <h2 className="mt-1.5 text-xl font-bold text-ink-900">{plan.nombre}</h2>
            <p className="mt-1 text-[13px] text-ink-700">
              {metodoPredeterminado
                ? `${metodoPredeterminado.marca} ***${metodoPredeterminado.ultimosCuatro} | ${formatExpiracion(
                    metodoPredeterminado.mesExpiracion,
                    metodoPredeterminado.anioExpiracion,
                  )}`
                : 'Sin método de pago registrado'}
            </p>
          </div>
        </div>

        <div className="hidden w-px self-stretch bg-line-soft/70 sm:block" aria-hidden="true" />
        <div className="h-px bg-line-soft/70 sm:hidden" aria-hidden="true" />

        <div className="flex flex-1 flex-col justify-center gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Próxima renovación</p>
              <p className="text-[13.5px] font-semibold text-ink-900">{subscription?.proxima_renovacion ? formatFecha(subscription.proxima_renovacion) : '—'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Tag className="h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Precio</p>
              <p className="text-[13.5px] font-semibold text-ink-900">{formatUSD(Number(subscription?.plan.precio_mensual ?? plan.precio))} / mes</p>
            </div>
          </div>
        </div>
      </section>
      {planChangeError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">No pudimos deshacer el cambio de plan. Intenta nuevamente.</p>}
      {subscription?.proximo_plan && (
        <div className="flex flex-col gap-3 rounded-lg border border-navy-200 bg-navy-50 p-3 text-sm text-navy-900 sm:flex-row sm:items-center sm:justify-between">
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

      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        <Card as="section" padding="lg" className="relative flex-1 overflow-hidden">
          <h2 className="text-base font-semibold text-ink-900">Beneficios de tu plan</h2>
          <ul className="mt-3 space-y-2">
            {plan.beneficios.map((b) => (
              <li key={b} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-ink-700">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                {b}
              </li>
            ))}
          </ul>
          <Trophy
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-6 -right-5 h-32 w-32 text-ink-300 opacity-15 sm:h-44 sm:w-44"
          />
        </Card>
        <nav aria-label="Acciones de la suscripción" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:w-[22rem] lg:grid-cols-1">
          {[
            { to: '/app/plan/suscripcion', icon: Crown, titulo: 'Administrar suscripción', detalle: 'Cambia o cancela tu plan', principal: true },
            { to: '/app/plan/metodos-pago', icon: CreditCard, titulo: 'Actualizar tarjeta', detalle: 'Métodos de pago guardados', principal: false },
            { to: '/app/plan/historial-pagos', icon: Receipt, titulo: 'Historial de pagos', detalle: 'Cobros y comprobantes', principal: false },
          ].map((a) => (
            <button
              key={a.to}
              type="button"
              onClick={() => navigate(a.to)}
              className={`flex min-h-16 flex-1 items-center gap-3 rounded-xl border px-4 py-3 text-left transition-[background-color,transform] duration-[var(--dur-fast)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                a.principal ? 'border-navy-600 bg-navy-600 text-white hover:bg-navy-700' : 'border-line bg-card text-ink-900 hover:bg-surface'
              }`}
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${a.principal ? 'bg-white/15' : 'bg-navy-100 text-navy-700'}`}>
                <a.icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold">{a.titulo}</span>
                <span className={`block text-[12px] ${a.principal ? 'text-white/75' : 'text-ink-500'}`}>{a.detalle}</span>
              </span>
            </button>
          ))}
        </nav>
      </div>

      <Card as="section" padding="lg">
        <h2 className="text-base font-semibold text-ink-900">Módulos y límites</h2>
        <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {modulos.map((m) => (
            <div key={m.nombre} className="flex items-center justify-between gap-2.5">
              <span className="text-[13px] text-ink-700">{m.nombre}</span>
              <Badge
                size="xs"
                className={m.incluido ? 'bg-emerald-soft text-emerald-deep' : 'bg-surface text-ink-500'}
              >
                {m.incluido ? 'Incluido' : 'No incluido'}
              </Badge>
            </div>
          ))}
        </div>
        <dl className="mt-3.5 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line-soft pt-3.5 sm:grid-cols-3">
          <div className="flex justify-between gap-3 text-[13px]">
            <dt className="text-ink-500">Empresas</dt>
            <dd className="text-right font-semibold text-ink-900">{plan.empresas}</dd>
          </div>
          <div className="flex justify-between gap-3 text-[13px]">
            <dt className="text-ink-500">Simulaciones</dt>
            <dd className="text-right font-semibold text-ink-900">{plan.simulaciones}</dd>
          </div>
          <div className="flex justify-between gap-3 text-[13px]">
            <dt className="text-ink-500">Soporte</dt>
            <dd className="text-right font-semibold text-ink-900">{plan.soporte}</dd>
          </div>
        </dl>
      </Card>

      <UsoYPagos
        limites={planConfigurado?.limits ?? null}
        empresas={empresas.length}
        simulacionesMes={usoReal?.simulacionesMes ?? null}
        habilitado={!isReadOnlyTour}
      />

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
        <h2 className="border-b border-line-soft px-4.5 py-4 text-base font-semibold text-ink-900">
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
