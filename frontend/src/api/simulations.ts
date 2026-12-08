import { apiClient } from './client'
import { createCompanyRequests } from './company-requests'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type SimulationScenarioSummary = components['schemas']['SimulationScenarioSummary']
export type SimulationScenarioDetail = components['schemas']['SimulationScenarioDetail']
export type CompanySimulation = components['schemas']['SimulationResponse']
export type CompanySimulationPage = components['schemas']['SimulationHistoryPage']

const historyRequests = createCompanyRequests<CompanySimulationPage>()
const detailRequests = createCompanyRequests<CompanySimulation>()

// --- Simulador (D65): catálogo publicado por el Admin, ejecución e historial en el servidor ---

export function getSimulationScenarios(): Promise<SimulationScenarioSummary[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/simulation-scenarios'))
}

export function getSimulationScenario(scenarioId: string): Promise<SimulationScenarioDetail> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/simulation-scenarios/{scenario_id}',
    { params: { path: { scenario_id: scenarioId } } },
  ))
}

export async function runCompanySimulation(
  companyId: string,
  scenarioId: string,
  inputs: Record<string, number>,
  financialBaseRecordId?: string,
): Promise<CompanySimulation> {
  const result = await getCompanyOpenApiResponse<CompanySimulation>(() => apiClient.POST(
    '/api/v1/companies/{company_id}/simulations',
    {
      params: { path: { company_id: companyId } },
      body: {
        scenario_id: scenarioId,
        inputs,
        ...(financialBaseRecordId ? { registro_financiero_base_id: financialBaseRecordId } : {}),
      },
    },
  ))
  historyRequests.invalidate(companyId)
  return result
}

export function getCompanySimulations(
  companyId: string,
  page = 1,
  pageSize = 10,
): Promise<CompanySimulationPage> {
  return historyRequests.read(companyId, `${page}:${pageSize}`, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/simulations',
    { params: { path: { company_id: companyId }, query: { page, page_size: pageSize } } },
  )))
}

export function getCompanySimulation(companyId: string, simulationId: string): Promise<CompanySimulation> {
  return detailRequests.read(companyId, simulationId, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/simulations/{simulation_id}',
    { params: { path: { company_id: companyId, simulation_id: simulationId } } },
  )))
}
