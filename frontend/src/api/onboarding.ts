import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { CompanyOnboardingPlanCode, CompanyOnboardingSnapshot } from './public'

export function completeCompanyTour(): Promise<CompanyOnboardingSnapshot> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/onboarding/tour-complete'))
}

export function simulateCompanyCheckout(
  planCode: CompanyOnboardingPlanCode,
): Promise<CompanyOnboardingSnapshot> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/onboarding/mock-checkout', {
    body: { plan_code: planCode },
  }))
}
