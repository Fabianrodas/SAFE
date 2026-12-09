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
export type AdminPlanDto = components['schemas']['AdminPlanResponse']
export type AdminPlanWrite = components['schemas']['AdminPlanWrite']
export type AdminPlanModule = components['schemas']['AdminPlanModuleResponse']
export type AdminPlansCatalog = components['schemas']['AdminPlansCatalogResponse']
export type AdminRolePermissions = components['schemas']['AdminRolePermissionsResponse']
export type AdminFinancialCatalog = components['schemas']['AdminFinancialCatalogResponse']
export type AdminFinancialCollection =
  | 'concepts'
  | 'cluster-concepts'
  | 'magnitudes'
  | 'indicators'
  | 'cluster-indicators'
  | 'benchmarks'
export type AdminFinancialRecordResponse =
  | components['schemas']['AdminFinancialConceptResponse']
  | components['schemas']['AdminFinancialClusterConceptResponse']
  | components['schemas']['AdminFinancialMagnitudeResponse']
  | components['schemas']['AdminFinancialIndicatorResponse']
  | components['schemas']['AdminFinancialClusterIndicatorResponse']
  | components['schemas']['AdminFinancialBenchmarkResponse']
export type AdminNormativeCatalogResponse = components['schemas']['AdminNormativeCatalogResponse']
export type AdminNormativeCollection = 'norms' | 'obligations' | 'rules' | 'parameters'
export type AdminNormativeRecordResponse =
  | components['schemas']['AdminNormativeNormResponse']
  | components['schemas']['AdminNormativeObligationResponse']
  | components['schemas']['AdminNormativeRuleResponse']
  | components['schemas']['AdminNormativeParameterResponse']

export type AdminMasterCatalog = components['schemas']['AdminMasterCatalogResponse']
export type AdminMasterCollection = 'clusters' | 'activities' | 'structures' | 'taxpayer-types' | 'specialties'
export type AdminMasterRecordResponse = components['schemas']['AdminMasterRecordResponse']

export function getAdminMasterCatalog(): Promise<AdminMasterCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/master-catalog'))
}

export function createAdminMasterRecord(
  collection: AdminMasterCollection,
  input: Record<string, unknown>,
): Promise<AdminMasterRecordResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/master-catalog/{collection}', {
    params: { path: { collection } },
    body: input,
  }))
}

export function updateAdminMasterRecord(
  collection: AdminMasterCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminMasterRecordResponse> {
  return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/master-catalog/{collection}/{record_id}', {
    params: { path: { collection, record_id: id } },
    body: input,
  }))
}

export type AdminSimulationCatalog = components['schemas']['AdminSimulationCatalogResponse']
export type AdminSimulationCollection = 'scenarios' | 'variables' | 'results'
export type AdminSimulationRecordResponse =
  | components['schemas']['AdminSimulationScenarioResponse']
  | components['schemas']['AdminSimulationVariableResponse']
  | components['schemas']['AdminSimulationResultResponse']
export type AdminSimulationWrite =
  | components['schemas']['AdminSimulationScenarioWrite']
  | components['schemas']['AdminSimulationVariableWrite']
  | components['schemas']['AdminSimulationResultWrite']

export function getAdminSimulationCatalog(): Promise<AdminSimulationCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/simulation-catalog'))
}

export function createAdminSimulationRecord(
  collection: AdminSimulationCollection,
  input: AdminSimulationWrite,
): Promise<AdminSimulationRecordResponse> {
  switch (collection) {
    case 'scenarios':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/simulation-catalog/scenarios', {
        body: input as components['schemas']['AdminSimulationScenarioWrite'],
      }))
    case 'variables':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/simulation-catalog/variables', {
        body: input as components['schemas']['AdminSimulationVariableWrite'],
      }))
    case 'results':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/simulation-catalog/results', {
        body: input as components['schemas']['AdminSimulationResultWrite'],
      }))
  }
}

export function updateAdminSimulationRecord(
  collection: AdminSimulationCollection,
  id: string,
  input: AdminSimulationWrite,
): Promise<AdminSimulationRecordResponse> {
  switch (collection) {
    case 'scenarios':
      return getCompanyOpenApiResponse(() => apiClient.PUT(
        '/api/v1/admin/simulation-catalog/scenarios/{scenario_id}',
        { params: { path: { scenario_id: id } }, body: input as components['schemas']['AdminSimulationScenarioWrite'] },
      ))
    case 'variables':
      return getCompanyOpenApiResponse(() => apiClient.PUT(
        '/api/v1/admin/simulation-catalog/variables/{variable_id}',
        { params: { path: { variable_id: id } }, body: input as components['schemas']['AdminSimulationVariableWrite'] },
      ))
    case 'results':
      return getCompanyOpenApiResponse(() => apiClient.PUT(
        '/api/v1/admin/simulation-catalog/results/{result_id}',
        { params: { path: { result_id: id } }, body: input as components['schemas']['AdminSimulationResultWrite'] },
      ))
  }
}

export function getAdminNormativeCatalog(): Promise<AdminNormativeCatalogResponse> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/normative-catalog'))
}

export function createAdminNormativeRecord(
  collection: AdminNormativeCollection,
  input: Record<string, unknown>,
): Promise<AdminNormativeRecordResponse> {
  switch (collection) {
    case 'norms':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/normative-catalog/norms', {
        body: input as components['schemas']['AdminNormativeNormWrite'],
      }))
    case 'obligations':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/normative-catalog/obligations', {
        body: input as components['schemas']['AdminNormativeObligationWrite'],
      }))
    case 'rules':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/normative-catalog/rules', {
        body: input as components['schemas']['AdminNormativeRuleWrite'],
      }))
    case 'parameters':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/normative-catalog/parameters', {
        body: input as components['schemas']['AdminNormativeParameterWrite'],
      }))
  }
}

export function updateAdminNormativeRecord(
  collection: AdminNormativeCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminNormativeRecordResponse> {
  switch (collection) {
    case 'norms':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/normative-catalog/norms/{norm_id}', {
        params: { path: { norm_id: id } },
        body: input as components['schemas']['AdminNormativeNormWrite'],
      }))
    case 'obligations':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/normative-catalog/obligations/{obligation_id}', {
        params: { path: { obligation_id: id } },
        body: input as components['schemas']['AdminNormativeObligationWrite'],
      }))
    case 'rules':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/normative-catalog/rules/{rule_id}', {
        params: { path: { rule_id: id } },
        body: input as components['schemas']['AdminNormativeRuleWrite'],
      }))
    case 'parameters':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/normative-catalog/parameters/{param_id}', {
        params: { path: { param_id: id } },
        body: input as components['schemas']['AdminNormativeParameterWrite'],
      }))
  }
}

export function submitAdminNormativeRuleReview(
  id: string,
  input: components['schemas']['AdminNormativeRuleReviewRequest'],
): Promise<AdminNormativeRecordResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/normative-catalog/rules/{rule_id}/submit-review',
    { params: { path: { rule_id: id } }, body: input },
  ))
}

export function reviewAdminNormativeRule(
  id: string,
  input: components['schemas']['AdminNormativeRuleReviewWrite'],
): Promise<AdminNormativeRecordResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/normative-catalog/rules/{rule_id}/review',
    { params: { path: { rule_id: id } }, body: input },
  ))
}

export function publishAdminNormativeRule(
  id: string,
  input: components['schemas']['AdminNormativeRulePublish'],
): Promise<AdminNormativeRecordResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/normative-catalog/rules/{rule_id}/publish',
    { params: { path: { rule_id: id } }, body: input },
  ))
}

export function getAdminFinancialCatalog(): Promise<AdminFinancialCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/financial-catalog'))
}

export function createAdminFinancialRecord(
  collection: AdminFinancialCollection,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecordResponse> {
  switch (collection) {
    case 'concepts':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/financial-catalog/concepts', {
        body: input as components['schemas']['AdminFinancialConceptWrite'],
      }))
    case 'cluster-concepts':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/financial-catalog/cluster-concepts', {
        body: input as components['schemas']['AdminFinancialClusterConceptWrite'],
      }))
    case 'magnitudes':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/financial-catalog/magnitudes', {
        body: input as components['schemas']['AdminFinancialMagnitudeWrite'],
      }))
    case 'indicators':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/financial-catalog/indicators', {
        body: input as components['schemas']['AdminFinancialIndicatorWrite'],
      }))
    case 'cluster-indicators':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/financial-catalog/cluster-indicators', {
        body: input as components['schemas']['AdminFinancialClusterIndicatorWrite'],
      }))
    case 'benchmarks':
      return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/financial-catalog/benchmarks', {
        body: input as components['schemas']['AdminFinancialBenchmarkWrite'],
      }))
  }
}

export function updateAdminFinancialRecord(
  collection: AdminFinancialCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecordResponse> {
  switch (collection) {
    case 'concepts':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/concepts/{record_id}', {
        params: { path: { record_id: id } },
        body: input as components['schemas']['AdminFinancialConceptWrite'],
      }))
    case 'cluster-concepts':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/cluster-concepts/{record_id}', {
        params: { path: { record_id: id } },
        body: input as components['schemas']['AdminFinancialClusterConceptWrite'],
      }))
    case 'magnitudes':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/magnitudes/{record_id}', {
        params: { path: { record_id: id } },
        body: input as components['schemas']['AdminFinancialMagnitudeWrite'],
      }))
    case 'indicators':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/indicators/{record_id}', {
        params: { path: { record_id: id } },
        body: input as components['schemas']['AdminFinancialIndicatorWrite'],
      }))
    case 'cluster-indicators':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/cluster-indicators/{record_id}', {
        params: { path: { record_id: id } },
        body: input as components['schemas']['AdminFinancialClusterIndicatorWrite'],
      }))
    case 'benchmarks':
      return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/benchmarks/{record_id}', {
        params: { path: { record_id: id } },
        body: input as components['schemas']['AdminFinancialBenchmarkWrite'],
      }))
  }
}

export function getAdminPlans(): Promise<AdminPlansCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/plans'))
}

export function getAdminRolePermissions(): Promise<AdminRolePermissions> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/roles/permissions'))
}

export function createAdminPlan(input: AdminPlanWrite): Promise<AdminPlanDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/plans', { body: input }))
}

export function updateAdminPlan(id: string, input: AdminPlanWrite): Promise<AdminPlanDto> {
  return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/plans/{plan_id}', {
    params: { path: { plan_id: id } },
    body: input,
  }))
}

export function deleteAdminPlan(id: string): Promise<void> {
  return getCompanyOpenApiResponse(() => apiClient.DELETE('/api/v1/admin/plans/{plan_id}', {
    params: { path: { plan_id: id } },
  }))
}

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

export type AdminHealthMethodology = components['schemas']['AdminHealthMethodologyResponse']

export function getAdminHealthMethodology(): Promise<AdminHealthMethodology> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/financial-catalog/health-methodology'))
}

export function updateAdminHealthMethodology(
  input: components['schemas']['AdminHealthMethodologyWrite'],
): Promise<AdminHealthMethodology> {
  return getCompanyOpenApiResponse(() => apiClient.PUT('/api/v1/admin/financial-catalog/health-methodology', { body: input }))
}
