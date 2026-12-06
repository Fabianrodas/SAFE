import type { CompanyOnboardingPlanCode } from '@/api/public'

const PLAN_INTENT_KEY = 'safe:company-onboarding-plan-intent'
const ALLOWED_PLAN_CODES = new Set<CompanyOnboardingPlanCode>([
  'ESENCIAL',
  'CRECIMIENTO',
  'CORPORATIVO',
])

export function isCompanyOnboardingPlanCode(value: unknown): value is CompanyOnboardingPlanCode {
  return typeof value === 'string' && ALLOWED_PLAN_CODES.has(value as CompanyOnboardingPlanCode)
}

export function rememberCompanyPlanIntent(value: string): boolean {
  if (!isCompanyOnboardingPlanCode(value)) return false
  try {
    window.sessionStorage.setItem(PLAN_INTENT_KEY, value)
  } catch {
    // No bloquees la navegación: el plan podrá elegirse manualmente al continuar.
  }
  return true
}

export function getCompanyPlanIntent(): CompanyOnboardingPlanCode | null {
  try {
    const value = window.sessionStorage.getItem(PLAN_INTENT_KEY)
    if (isCompanyOnboardingPlanCode(value)) return value
    if (value) window.sessionStorage.removeItem(PLAN_INTENT_KEY)
  } catch {
    // El flujo sigue disponible si el navegador bloquea el almacenamiento de sesión.
  }
  return null
}

export function clearCompanyPlanIntent(): void {
  try {
    window.sessionStorage.removeItem(PLAN_INTENT_KEY)
  } catch {
    // No hay datos del servidor que deban revertirse si el almacenamiento está bloqueado.
  }
}
