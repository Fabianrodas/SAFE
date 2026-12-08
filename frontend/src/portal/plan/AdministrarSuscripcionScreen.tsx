import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Crown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { formatUSD } from '@/portal/financiero/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { setSubscriptionRenewal, type MySubscription } from '@/api/public'
import { useMySubscription } from './useMySubscription'
import { CancelarSuscripcionModal } from './CancelarSuscripcionModal'
import { Card } from '@/portal/components/Card'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { Migas } from '@/portal/components/Migas'
import { AYUDA_PLAN } from './ayudas-campos'
import { PlanBillingNotice } from './PlanBillingNotice'
import { hoyEcuador } from '@/lib/fecha-ecuador'

function fechaSuscripcion(value: string | null): string {
  return value ? formatFecha(value) : '—'
}

const ESTADO: Record<string, string> = {
  ACTIVA: 'Activa',
  PRUEBA: 'En periodo de prueba',
  CANCELADA: 'Cancelada',
  VENCIDA: 'Vencida',
  PENDIENTE_PAGO: 'Pendiente de pago',
  SUSPENDIDA: 'Suspendida',
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000)
}

export function AdministrarSuscripcionScreen() {
  const navigate = useNavigate()
  const { subscription, loading, error, billingMode, onboardingPlanCode, reload, setSubscription } = useMySubscription()
  const [modalAbierto, setModalAbierto] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState(false)

  const toggleRenewal = async () => {
    if (!subscription) return
    setSaving(true)
    setActionError(false)
    try {
      setSubscription(await setSubscriptionRenewal(!subscription.renovacion_automatica))
    } catch {
      setActionError(true)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p role="status" className="p-6 text-sm text-ink-600">Cargando la suscripción…</p>
  if (billingMode === 'SIMULATED' || billingMode === 'NO_SUBSCRIPTION') return (
    <div className="space-y-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Administrar suscripción" to="/app/plan" />
        <h1 className="mt-1.5 text-2xl font-bold text-ink-900">Administrar suscripción</h1>
      </div>
      <PlanBillingNotice mode={billingMode} planCode={onboardingPlanCode} />
    </div>
  )
  if (error || !subscription) return (
    <div role="alert" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
      <p>No pudimos cargar tu suscripción.</p>
      <Button variant="outline" onClick={() => void reload()}>Reintentar</Button>
    </div>
  )
  const plan = subscription.plan
  const isCancelled = subscription.estado === 'CANCELADA' || subscription.estado === 'VENCIDA'

  const estadoTexto = ESTADO[subscription.estado] ?? 'Sin estado'
  const fin = subscription.proxima_renovacion ?? subscription.fecha_fin
  const totalDias = fin ? Math.max(1, diasEntre(subscription.fecha_inicio, fin)) : null
  const transcurridos = totalDias ? Math.min(totalDias, Math.max(0, diasEntre(subscription.fecha_inicio, hoyEcuador()))) : 0
  const restantes = totalDias ? totalDias - transcurridos : null

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Administrar suscripción" to="/app/plan" />
        <h1 className="mt-1.5 text-2xl font-bold text-ink-900">Administrar suscripción</h1>
      </div>

      <Card as="section" className="flex flex-col gap-5 p-5 md:flex-row md:items-center">
        <div className="flex flex-1 items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-navy-100 text-navy-700">
            <Crown className="h-7 w-7" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${isCancelled ? 'bg-surface text-ink-700' : 'bg-emerald-soft text-emerald-deep'}`}>{estadoTexto}</span>
            <h2 className="mt-1 text-[22px] font-bold leading-tight text-ink-900">{plan.nombre}</h2>
            <p className="num text-[14px] text-ink-700"><span className="text-[18px] font-semibold text-ink-900">{formatUSD(Number(plan.precio_mensual))}</span> / mes · {plan.moneda}</p>
          </div>
        </div>
        {totalDias !== null && restantes !== null && (
          <div className="flex-1 md:max-w-md">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="flex items-center gap-1.5 font-semibold text-ink-900">Ciclo actual<AyudaInfo tema="Ciclo actual" texto={AYUDA_PLAN.ciclo} /></span>
              <span className="text-ink-500">{isCancelled ? 'Acceso hasta' : 'Renueva el'} {fechaSuscripcion(fin)}</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface" role="meter" aria-label="Avance del ciclo de facturación" aria-valuemin={0} aria-valuemax={totalDias} aria-valuenow={transcurridos}>
              <span className="block h-full rounded-full bg-navy-600" style={{ width: `${(transcurridos / totalDias) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[12px] text-ink-500">
              {restantes === 0 ? 'El ciclo termina hoy' : `Quedan ${restantes} ${restantes === 1 ? 'día' : 'días'} · inició el ${formatFecha(subscription.fecha_inicio)}`}
            </p>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card as="section" className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-[16px] font-semibold text-ink-900">Renovación automática</h2>
                <AyudaInfo tema="Renovación automática" texto={AYUDA_PLAN.renovacion} />
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
                {subscription.renovacion_automatica
                  ? `Tu plan se renovará el ${fechaSuscripcion(subscription.proxima_renovacion)} con tu método de pago predeterminado.`
                  : 'Tu plan no se renovará solo. Al terminar el ciclo perderás el acceso a los módulos del plan.'}
              </p>
            </div>
            <Switch
              checked={subscription.renovacion_automatica}
              onCheckedChange={() => void toggleRenewal()}
              label={subscription.renovacion_automatica ? 'Desactivar renovación automática' : 'Activar renovación automática'}
              disabled={saving || isCancelled}
              className="mt-0.5"
            />
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
            <p className="text-[13px] text-ink-700">¿Necesitas más empresas o módulos?</p>
            <Button onClick={() => navigate('/app/plan/cambiar')} disabled={isCancelled}>
              Cambiar plan
            </Button>
          </div>
          {actionError && <p role="alert" className="text-sm text-destructive">No se guardó el cambio. Intenta nuevamente.</p>}
        </Card>

        <Card as="section" className="flex flex-col gap-3 border-destructive/25 p-5">
          <h2 className="text-[16px] font-semibold text-ink-900">Cancelar suscripción</h2>
          {subscription.estado === 'CANCELADA' ? (
            <p className="text-[13px] leading-relaxed text-ink-700">
              Tu suscripción fue cancelada. Conservas el acceso hasta el {fechaSuscripcion(subscription.fecha_fin)}.
            </p>
          ) : (
            <p className="text-[13px] leading-relaxed text-ink-700">
              Si cancelas, mantienes el acceso hasta el final del ciclo actual y no se te volverá a cobrar. Tus datos se conservan.
            </p>
          )}
          <Button
            variant="outline"
            className="mt-auto w-fit border-destructive text-destructive hover:bg-danger-soft"
            onClick={() => setModalAbierto(true)}
            disabled={isCancelled || saving}
          >
            Cancelar suscripción
          </Button>
        </Card>
      </div>

      <CancelarSuscripcionModal
        abierto={modalAbierto}
        onCerrar={() => setModalAbierto(false)}
        onCancelled={(result: MySubscription) => { setSubscription(result); setActionError(false) }}
      />
    </div>
  )
}
