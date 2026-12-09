import { apiClient } from './client'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type AdminDashboardMetrics = components['schemas']['AdminDashboardMetricsResponse']

export function getAdminDashboardMetrics(): Promise<AdminDashboardMetrics> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/dashboard-metrics'))
}
