import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { CollaboratorTutorial, CompanyTutorial } from './public'

export function getMyTutorials(): Promise<CompanyTutorial[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/me/tutorials'))
}

export function getMyCollaboratorTutorials(): Promise<CollaboratorTutorial[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/tutorials'))
}
