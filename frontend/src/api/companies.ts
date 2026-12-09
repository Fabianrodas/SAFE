import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { components } from './generated/schema'
import type {
  CompanyDemoMarker,
  CompanyOnboardingCatalogs,
  CompanyRegistrationRequest,
  CompanyRegistrationResponse,
  OwnedCompanyRecord,
  RucFormatValidation,
} from './public'

export function getCompanyOnboardingCatalogs(): Promise<CompanyOnboardingCatalogs> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/catalogs/company-onboarding'))
}

export function validateCompanyRuc(ruc: string): Promise<RucFormatValidation> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/catalogs/company-onboarding/validate-ruc',
    { body: { ruc } },
  ))
}

export function registerCompany(payload: CompanyRegistrationRequest): Promise<CompanyRegistrationResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/companies', { body: payload }))
}

export function getOwnedCompanies(): Promise<OwnedCompanyRecord[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/companies'))
}

export function getCompanyDemoMarker(): Promise<CompanyDemoMarker> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/tour/company-demo'))
}

export function activateOwnedCompany(
  id: string,
): Promise<components['schemas']['CompanyActivationResponse']> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/activate',
    { params: { path: { company_id: id } } },
  ))
}

export function updateOwnedCompany(
  id: string,
  payload: components['schemas']['CompanyPatchRequest'],
): Promise<components['schemas']['CompanyRecordResponse']> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}',
    { params: { path: { company_id: id } }, body: payload },
  ))
}