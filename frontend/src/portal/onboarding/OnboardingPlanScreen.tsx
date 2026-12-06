import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, CreditCard, ShieldCheck } from 'lucide-react'
import { simulateCompanyCheckout, type CompanyOnboardingPlanCode } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { Dialog } from '@/components/ui/dialog'
import { PLANES_INICIO_MOCK } from './planes-mock'
import { clearCompanyPlanIntent, getCompanyPlanIntent } from './planIntent'

export function OnboardingPlanScreen() {
  const { updateUser } = useAuth()
  const navigate = useNavigate()
  const [selected, setSelected] = useState<CompanyOnboardingPlanCode | null>(() => getCompanyPlanIntent())
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirmarCompra() {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      await simulateCompanyCheckout(selected)
      clearCompanyPlanIntent()
      updateUser({ onboardingState: 'PENDIENTE_EMPRESA', onboardingPlanCode: selected })
      navigate('/app/empresa/registrar', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar tu selección. Intenta nuevamente.')
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6" aria-labelledby="onboarding-plan-title">
      <header className="max-w-3xl">
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-emerald-700">Tu siguiente paso</p>
        <h1 id="onboarding-plan-title" className="mt-2 text-3xl font-bold text-ink-900">Escoge el plan ideal para tu empresa</h1>
        <p className="mt-2 text-base leading-relaxed text-ink-700">Estos precios son de muestra. La compra es simulada, no se realizará ningún cobro y todos los planes habilitan los módulos de Empresa.</p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        {PLANES_INICIO_MOCK.map((plan) => {
          const active = selected === plan.codigo
          return (
            <button key={plan.codigo} type="button" aria-pressed={active} onClick={() => { setSelected(plan.codigo); setConfirming(false) }} className={`flex min-h-64 flex-col rounded-2xl border p-5 text-left transition-colors ${active ? 'border-navy-600 bg-navy-50 ring-2 ring-navy-500/20 dark:bg-navy-950/30' : 'border-line bg-card hover:border-navy-300'}`}>
              <span className="flex w-full items-start justify-between gap-2">
                <span className="text-lg font-bold text-ink-900">Plan {plan.nombre}</span>
                <span className={`grid h-6 w-6 place-items-center rounded-full border ${active ? 'border-navy-600 bg-navy-600 text-white' : 'border-line text-transparent'}`}><Check className="h-4 w-4" aria-hidden="true" /></span>
              </span>
              <span className="mt-4 text-3xl font-bold text-ink-900">${plan.precio}<span className="text-sm font-medium text-ink-600"> / mes</span></span>
              <span className="mt-3 text-sm leading-relaxed text-ink-700">{plan.resumen}</span>
              <span className="mt-auto flex items-center gap-2 pt-5 text-sm font-semibold text-emerald-700"><ShieldCheck className="h-4 w-4" aria-hidden="true" />Todos los módulos de Empresa</span>
            </button>
          )
        })}
      </div>

      {selected && (
        <button
          type="button"
          aria-hidden={confirming}
          tabIndex={confirming ? -1 : undefined}
          disabled={confirming}
          onClick={() => setConfirming(true)}
          className="min-h-12 self-start rounded-lg bg-navy-700 px-5 font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
        >
          Continuar con {PLANES_INICIO_MOCK.find((plan) => plan.codigo === selected)?.nombre}
        </button>
      )}
      {selected && (
        <Dialog
          open={confirming}
          onClose={() => { if (!busy) setConfirming(false) }}
          title={<>Confirmar plan {PLANES_INICIO_MOCK.find((plan) => plan.codigo === selected)?.nombre}</>}
          className="max-w-md p-6"
        >
            <CreditCard className="h-7 w-7 text-navy-700" aria-hidden="true" />
            <p className="mt-3 text-sm leading-relaxed text-ink-700">Este paso solo guarda una selección de prueba. No ingreses datos de tarjeta: no habrá cobro ni renovación.</p>
            {error && <p role="alert" className="mt-3 text-sm font-semibold text-destructive">{error}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="min-h-11 rounded-lg border border-line px-4 font-semibold text-ink-700">Volver</button>
              <button type="button" disabled={busy} onClick={() => void confirmarCompra()} className="min-h-11 rounded-lg bg-navy-700 px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Guardando…' : 'Simular compra'}</button>
            </div>
        </Dialog>
      )}
    </section>
  )
}
