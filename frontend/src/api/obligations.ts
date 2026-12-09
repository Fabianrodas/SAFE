import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type {
  CompanyObligationItem,
  CompanyObligations,
  ObligationCompletion,
  ObligationGeneration,
  ReminderPreference,
} from './public'

export function getCompanyObligations(
  companyId: string,
  fechaLimiteDesde: string,
  fechaLimiteHasta: string,
  asOf: string,
): Promise<CompanyObligations> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/obligations',
    {
      params: {
        path: { company_id: companyId },
        query: {
          fecha_limite_desde: fechaLimiteDesde,
          fecha_limite_hasta: fechaLimiteHasta,
          as_of: asOf,
        },
      },
    },
  ))
}

export function getCompanyObligation(
  companyId: string,
  obligationId: string,
  asOf: string,
): Promise<CompanyObligationItem> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/obligations/{obligation_id}',
    {
      params: {
        path: { company_id: companyId, obligation_id: obligationId },
        query: { as_of: asOf },
      },
    },
  ))
}

export async function updateCompanyObligationReminder(
  companyId: string,
  obligationId: string,
  activo: boolean,
  diasAnticipacion = 7,
): Promise<ReminderPreference> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder',
    {
      params: { path: { company_id: companyId, obligation_id: obligationId } },
      body: { activo, dias_anticipacion: diasAnticipacion },
    },
  ))
}

export function generateCompanyObligations(
  companyId: string,
  periodoDesde: string,
  periodoHasta: string,
): Promise<ObligationGeneration> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/obligations/generate',
    {
      params: { path: { company_id: companyId } },
      body: { periodo_desde: periodoDesde, periodo_hasta: periodoHasta },
    },
  ))
}

export function completeCompanyObligation(
  companyId: string,
  obligationId: string,
  notas?: string,
): Promise<ObligationCompletion> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}/obligations/{obligation_id}/complete',
    {
      params: { path: { company_id: companyId, obligation_id: obligationId } },
      body: { notas: notas ?? null },
    },
  ))
}