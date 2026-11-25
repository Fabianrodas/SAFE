import { useEffect, useId, useState } from 'react'
import {
  getAdminHealthMethodology,
  updateAdminHealthMethodology,
  type AdminHealthMethodology,
} from '@/api/public'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { formatDate } from '@/portal/admin/lib/format'

type Props = { ensureStepUp: (totpCode?: string) => Promise<void> }

/** Interruptor "Metodología de salud validada": sin él, ninguna empresa ve puntaje de salud. */
export function HealthMethodologyPanel({ ensureStepUp }: Props) {
  const baseId = useId()
  const [current, setCurrent] = useState<AdminHealthMethodology | null>(null)
  const [yellowPoints, setYellowPoints] = useState('55')
  const [totpCode, setTotpCode] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let mounted = true
    getAdminHealthMethodology()
      .then((value) => {
        if (!mounted) return
        setCurrent(value)
        setYellowPoints(String(Number(value.puntos_amarillo)))
      })
      .catch(() => { if (mounted) setError('No pudimos cargar la metodología de salud.') })
    return () => { mounted = false }
  }, [])

  const submit = async (validada: boolean) => {
    const points = Number(yellowPoints)
    if (!Number.isFinite(points) || points < 0 || points > 100) {
      setError('Los puntos del amarillo deben estar entre 0 y 100.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await ensureStepUp(totpCode || undefined)
      setCurrent(await updateAdminHealthMethodology({ validada, puntos_amarillo: points }))
      setTotpCode('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar la metodología.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby={`${baseId}-title`} className="mt-4 rounded-lg border p-4">
      <h3 id={`${baseId}-title`}>Metodología de salud validada</h3>
      <p className="mt-1 text-sm">
        El puntaje de salud se calcula con los pesos de cada indicador. Mientras esté apagado, las
        empresas solo ven el conteo por color del semáforo.
      </p>
      {current ? (
        <p role="status" className="mt-2 text-sm">
          {current.validada
            ? `Encendido (versión ${current.version}). Aprobó ${current.aprobado_por_correo ?? 'un usuario eliminado'} el ${formatDate(current.aprobado_en, true)}.`
            : `Apagado (versión ${current.version}). Las empresas no ven puntaje.`}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm" htmlFor={`${baseId}-yellow`}>
          Puntos del amarillo (0–100)
          <input id={`${baseId}-yellow`} inputMode="decimal" value={yellowPoints} onChange={(event) => setYellowPoints(event.target.value)} className="w-28" />
        </label>
        <label className="flex flex-col text-sm" htmlFor={`${baseId}-totp`}>
          Código de autenticación
          <input id={`${baseId}-totp`} inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={totpCode} onChange={(event) => setTotpCode(event.target.value)} className="w-32" />
        </label>
        {current?.validada ? (
          <AdminButton disabled={saving} onClick={() => void submit(false)}>Apagar puntaje</AdminButton>
        ) : (
          <AdminButton variant="primary" disabled={saving || !current} onClick={() => void submit(true)}>Validar y encender</AdminButton>
        )}
      </div>
      {error ? <p role="alert" className="mt-2 text-sm">{error}</p> : null}
    </section>
  )
}
