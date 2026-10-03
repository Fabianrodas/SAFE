import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { formatUSD } from '@/portal/financiero/formato'
import { scheduleSubscriptionPlan } from '@/api/public'
import type { PlanCatalogView } from './usePlanCatalog'
import { Dialog } from '@/components/ui/dialog'

export function CambiarPlanModal({
  plan,
  abierto,
  onCerrar,
}: {
  plan: Pick<PlanCatalogView, 'codigo' | 'nombre' | 'precio'>
  abierto: boolean
  onCerrar: () => void
}) {
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  if (!abierto) return null

  const confirmar = async () => {
    setSaving(true)
    setError(false)
    try {
      await scheduleSubscriptionPlan(plan.codigo)
      onCerrar()
      navigate('/app/plan')
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} title={`Cambiar a ${plan.nombre}`} className="max-w-[440px]">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        El cambio a {formatUSD(plan.precio)} por mes quedará programado para el siguiente ciclo. No se hará
        ningún cobro ahora; los cobros se procesarán al llegar la fecha de cambio.
      </p>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-destructive">No pudimos programar el cambio. Intenta nuevamente.</p>}
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={onCerrar} disabled={saving}>
          Volver
        </Button>
        <Button onClick={() => void confirmar()} disabled={saving}>
          Confirmar cambio
        </Button>
      </div>
    </Dialog>
  )
}
