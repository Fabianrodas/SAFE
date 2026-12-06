import type { CompanyOnboardingPlanCode } from '@/api/public'
import { PLANES_INICIO_MOCK } from '@/portal/onboarding/planes-mock'

type Props = {
  mode: 'SIMULATED' | 'NO_SUBSCRIPTION'
  planCode?: CompanyOnboardingPlanCode
}

export function PlanBillingNotice({ mode, planCode }: Props) {
  if (mode === 'SIMULATED') {
    const plan = PLANES_INICIO_MOCK.find((item) => item.codigo === planCode)
    return (
      <section aria-label="Estado de facturación" className="rounded-xl border border-emerald-brand/30 bg-emerald-brand/10 p-4">
        <h2 className="font-semibold text-ink-900">Plan {plan?.nombre ?? 'de inicio'} · compra simulada</h2>
        <p className="mt-1 text-sm text-ink-700">El onboarding habilita todos los módulos de Empresa. No crea cobros, renovaciones ni métodos de pago reales.</p>
      </section>
    )
  }

  return (
    <section aria-label="Estado de facturación" className="rounded-xl border border-line bg-card p-4">
      <h2 className="font-semibold text-ink-900">Esta cuenta todavía no tiene una suscripción</h2>
      <p className="mt-1 text-sm text-ink-700">No hay renovaciones, cambios de ciclo ni pagos que administrar.</p>
    </section>
  )
}
