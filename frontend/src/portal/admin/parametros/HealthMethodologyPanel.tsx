import { useEffect, useId, useState } from 'react'
import {
  getAdminHealthMethodology,
  updateAdminHealthMethodology,
  type AdminHealthMethodology,
} from '@/api/public'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { formatDate } from '@/portal/admin/lib/format'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'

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
    <section aria-labelledby={`${baseId}-title`} className="mt-4 rounded-xl border border-line bg-surface/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`${baseId}-title`} className="text-[15px] font-semibold text-ink-900">Metodología de salud validada</h3>
        <AyudaInfo tema="Metodología de salud" texto="Cuando está encendida, cada empresa ve un puntaje de 0 a 100 calculado con los pesos de sus indicadores. Enciéndela solo cuando los pesos y umbrales estén revisados." />
        {current ? <AdminStatusBadge status={current.validada ? 'Encendida' : 'Apagada'} tone={current.validada ? 'success' : 'neutral'} /> : null}
      </div>
      <p className="mt-1 text-[13px] text-ink-700">
        El puntaje de salud se calcula con los pesos de cada indicador. Mientras esté apagado, las
        empresas solo ven el conteo por color del semáforo.
      </p>
      {current ? (
        <p role="status" className="mt-2 text-[13px] text-ink-700">
          {current.validada
            ? `Encendido (versión ${current.version}). Aprobó ${current.aprobado_por_correo ?? 'un usuario eliminado'} el ${formatDate(current.aprobado_en, true)}.`
            : `Apagado (versión ${current.version}). Las empresas no ven puntaje.`}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-[13px] font-semibold text-ink-700" htmlFor={`${baseId}-yellow`}>
          Puntos del amarillo (0–100)
          <input id={`${baseId}-yellow`} inputMode="decimal" value={yellowPoints} onChange={(event) => setYellowPoints(event.target.value)} className="w-28 mt-1.5 min-h-11 rounded-lg border border-[var(--admin-input-border)] bg-card px-3 text-[13px] text-ink-900" />
        </label>
        <label className="flex flex-col text-[13px] font-semibold text-ink-700" htmlFor={`${baseId}-totp`}>
          Código de autenticación
          <input id={`${baseId}-totp`} inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={totpCode} onChange={(event) => setTotpCode(event.target.value)} className="w-32 mt-1.5 min-h-11 rounded-lg border border-[var(--admin-input-border)] bg-card px-3 text-[13px] text-ink-900" />
        </label>
        {current?.validada ? (
          <AdminButton disabled={saving} onClick={() => void submit(false)}>Apagar puntaje</AdminButton>
        ) : (
          <AdminButton variant="primary" disabled={saving || !current} onClick={() => void submit(true)}>Validar y encender</AdminButton>
        )}
      </div>
      {error ? <p role="alert" className="mt-2 text-[13px] font-semibold text-[var(--admin-danger-text)]">{error}</p> : null}
    </section>
  )
}
