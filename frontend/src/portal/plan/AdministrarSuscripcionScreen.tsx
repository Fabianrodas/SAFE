import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatUSD } from '@/portal/financiero/formato'
import { formatFecha } from '@/portal/obligaciones/formato'
import { setSubscriptionRenewal, type MySubscription } from '@/api/public'
import { useMySubscription } from './useMySubscription'
import { CancelarSuscripcionModal } from './CancelarSuscripcionModal'
import { Card } from '@/portal/components/Card'

function fechaSuscripcion(value: string | null): string {
  return value ? formatFecha(value) : '—'
}

export function AdministrarSuscripcionScreen() {
  const navigate = useNavigate()
  const { subscription, loading, error, reload, setSubscription } = useMySubscription()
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
  if (error || !subscription) return (
    <div role="alert" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
      <p>No pudimos cargar tu suscripción.</p>
      <Button variant="outline" onClick={() => void reload()}>Reintentar</Button>
    </div>
  )
  const plan = subscription.plan
  const isCancelled = subscription.estado === 'CANCELADA' || subscription.estado === 'VENCIDA'

  const campos: { label: string; valor: string }[] = [
    { label: 'Plan', valor: plan.nombre },
    { label: 'Código', valor: plan.codigo },
    { label: 'Descripción', valor: `Suscripción mensual al ${plan.nombre} de SAFE.` },
    { label: 'Precio', valor: formatUSD(Number(plan.precio_mensual)) },
    { label: 'Moneda', valor: plan.moneda },
    { label: 'Periodo de prueba', valor: subscription.estado === 'PRUEBA' ? `Hasta el ${fechaSuscripcion(subscription.fecha_fin)}` : 'No aplica' },
    { label: 'Estado', valor: subscription.estado },
    { label: 'Inicio', valor: formatFecha(subscription.fecha_inicio) },
    { label: 'Fin del periodo', valor: fechaSuscripcion(subscription.fecha_fin) },
    { label: 'Próxima renovación', valor: fechaSuscripcion(subscription.proxima_renovacion) },
    { label: 'Renovación automática', valor: subscription.renovacion_automatica ? 'Activada' : 'Desactivada' },
    { label: 'Cancelación', valor: subscription.fecha_cancelacion ? 'Solicitada' : 'Sin solicitudes' },
  ]

  return (
    <div className="space-y-5">
      <div>
        <button
          type="button"
          onClick={() => navigate('/app/plan')}
          className="flex min-h-8 items-center gap-1.5 text-[13px] font-semibold text-navy-500 hover:text-navy-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Mi plan
        </button>
        <h1 className="mt-1.5 text-2xl font-bold text-ink-900">Administrar suscripción</h1>
      </div>

      <Card as="section" className="p-5">
        <dl className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          {campos.map((c) => (
            <div key={c.label}>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{c.label}</dt>
              <dd className="mt-1 text-[13.5px] text-ink-900">{c.valor}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4.5 flex flex-wrap gap-2.5 border-t border-line-soft pt-4">
          <Button onClick={() => navigate('/app/plan/cambiar')} disabled={isCancelled}>
            Cambiar plan
          </Button>
          <Button variant="outline" onClick={() => void toggleRenewal()} disabled={saving || isCancelled}>
            {subscription.renovacion_automatica ? 'Desactivar renovación automática' : 'Activar renovación automática'}
          </Button>
          <Button
            variant="outline"
            className="border-destructive text-destructive hover:bg-danger-soft"
            onClick={() => setModalAbierto(true)}
            disabled={isCancelled || saving}
          >
            Cancelar suscripción
          </Button>
        </div>
        {actionError && <p role="alert" className="mt-3 text-sm text-destructive">No se guardó el cambio. Intenta nuevamente.</p>}
        {subscription.estado === 'CANCELADA' && (
          <p className="mt-3 text-[13px] text-ink-700">
            Tu suscripción fue cancelada. Conservas el acceso hasta el {fechaSuscripcion(subscription.fecha_fin)}.
          </p>
        )}
      </Card>

      <CancelarSuscripcionModal
        abierto={modalAbierto}
        onCerrar={() => setModalAbierto(false)}
        onCancelled={(result: MySubscription) => { setSubscription(result); setActionError(false) }}
      />
    </div>
  )
}
