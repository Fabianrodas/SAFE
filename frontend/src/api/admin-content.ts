import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { AdminCommunication, AdminCommunicationWrite, AdminTutorialCatalog, AdminTutorialDto, AdminTutorialWrite } from './public'

export function getAdminTutorialCatalog(): Promise<AdminTutorialCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/tutorials'))
}

export function createAdminTutorial(input: AdminTutorialWrite): Promise<AdminTutorialDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/tutorials', { body: input }))
}

export function updateAdminTutorial(
  id: string,
  input: AdminTutorialWrite,
): Promise<AdminTutorialDto> {
  return getCompanyOpenApiResponse(() => apiClient.PUT(
    '/api/v1/admin/tutorials/{tutorial_id}',
    { params: { path: { tutorial_id: id } }, body: input },
  ))
}

export function deleteAdminTutorial(id: string): Promise<void> {
  return getCompanyOpenApiResponse<void>(() => apiClient.DELETE(
    '/api/v1/admin/tutorials/{tutorial_id}',
    { params: { path: { tutorial_id: id } } },
  ))
}

export function getAdminCommunications(): Promise<AdminCommunication[]> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/communications'))
}

export function createAdminCommunication(input: AdminCommunicationWrite): Promise<AdminCommunication> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/admin/communications', { body: input }))
}

export function updateAdminCommunication(id: string, input: AdminCommunicationWrite): Promise<AdminCommunication> {
  return getCompanyOpenApiResponse(() => apiClient.PUT(
    '/api/v1/admin/communications/{communication_id}',
    { params: { path: { communication_id: id } }, body: input },
  ))
}

export function changeAdminCommunicationState(id: string, action: 'publish' | 'archive'): Promise<AdminCommunication> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/communications/{communication_id}/{action}',
    { params: { path: { communication_id: id, action } } },
  ))
}
