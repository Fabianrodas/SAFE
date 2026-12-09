import { apiClient } from './client'
import { createCompanyRequests } from './company-requests'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type FinancialUsage = components['schemas']['FinancialUsageResponse']

const usageRequests = createCompanyRequests<FinancialUsage>()

export function getFinancialUsage(companyId: string): Promise<FinancialUsage> {
  return usageRequests.read(companyId, 'usage', () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-usage',
    { params: { path: { company_id: companyId } } },
  )))
}
