import { apiClient } from './client'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type AdminDashboardMetrics = components['schemas']['AdminDashboardMetricsResponse']

export function getAdminDashboardMetrics(): Promise<AdminDashboardMetrics> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/dashboard-metrics'))
}

export type AdminOperationalIncident = components['schemas']['AdminOperationalIncidentResponse']
export type AdminOperationalLog = components['schemas']['AdminOperationalLogResponse']
export type AdminOperationalAudit = components['schemas']['AdminOperationalAuditResponse']
export type AdminOperationsAuditPage = components['schemas']['AdminOperationsAuditResponse']
export type AdminOperationsAuditTab = 'incidents' | 'logs' | 'audits'
export type AdminOperationsAuditFilters = {
  q?: string
  status?: string
  secondary?: string
  date_from?: string
  date_to?: string
}
export type AdminSecurityAlert = components['schemas']['AdminSecurityAlertResponse']
export type AdminSecurityAlertsResponse = components['schemas']['AdminSecurityAlertsResponse']

export function getAdminOperationsAudit(
  offset = 0,
  tab?: AdminOperationsAuditTab,
  filters: AdminOperationsAuditFilters = {},
  cursor?: string | null,
): Promise<AdminOperationsAuditPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/operations-audit', {
    params: {
      query: {
        offset,
        tab,
        q: filters.q?.trim() || undefined,
        status: filters.status?.trim() || undefined,
        secondary: filters.secondary?.trim() || undefined,
        date_from: filters.date_from,
        date_to: filters.date_to,
        cursor: cursor || undefined,
      },
    },
  }))
}

export function getAdminSecurityAlerts(): Promise<AdminSecurityAlertsResponse> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/security-alerts'))
}

export function resolveAdminIncident(id: string): Promise<AdminOperationalIncident> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/operations-audit/incidents/{incident_id}/resolve',
    { params: { path: { incident_id: id } } },
  ))
}
