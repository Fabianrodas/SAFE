import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cancelCurrentSubscription, type MySubscription } from '@/api/public'
import { Dialog } from '@/components/ui/dialog'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_PLAN } from './ayudas-campos'

export function CancelarSuscripcionModal({
  abierto,
  onCerrar,
  onCancelled,
}: {
  abierto: boolean
  onCerrar: () => void
  onCancelled: (subscription: MySubscription) => void
}) {
  const navigate = useNavigate()
  const [motivo, setMotivo] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  if (!abierto) return null

  const confirmar = async () => {
    setSaving(true)
    setError(false)
    try {
      const subscription = await cancelCurrentSubscription(motivo)
      onCancelled(subscription)
      onCerrar()
      navigate('/app/plan/suscripcion')
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} title="Cancelar suscripción" className="max-w-[440px]">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        La cancelación detiene la renovación automática. Conservas el acceso hasta el final del periodo vigente.
      </p>
      <div className="mt-4">
        <div className="flex items-center gap-1.5">
          <label htmlFor="cancelar-motivo" className="text-[13px] font-medium text-ink-700">
            Motivo de la cancelación (opcional)
          </label>
          <AyudaInfo tema="Motivo de la cancelación" texto={AYUDA_PLAN.cancelar} />
        </div>
        <Textarea
          id="cancelar-motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Cuéntanos por qué cancelas"
          className="mt-1.5"
          rows={3}
        />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">No pudimos cancelar la suscripción. Intenta nuevamente.</p>}
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={onCerrar} disabled={saving}>
          Volver
        </Button>
        <Button className="bg-destructive text-white hover:bg-destructive/90" onClick={() => void confirmar()} disabled={saving}>
          Confirmar cancelación
        </Button>
      </div>
    </Dialog>
  )
}
