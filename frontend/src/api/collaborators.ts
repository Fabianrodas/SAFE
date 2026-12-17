import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { components } from './generated/schema'
import type {
  CollaboratorDashboard,
  CollaboratorProfileDto,
  CollaboratorProfilePatch,
  CollaboratorRequestDto,
  CollaboratorRequestsPage,
  CollaboratorServiceDto,
  CollaboratorServiceInput,
  CollaboratorServicesPage,
  MarketplaceRescheduleProposalDto,
} from './public'

export function getMyCollaboratorProfile(): Promise<CollaboratorProfileDto> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/profile'))
}

export function getMyCollaboratorDashboard(
  vista: CollaboratorDashboard['vista'] = 'MES',
): Promise<CollaboratorDashboard> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/dashboard',
    { params: { query: { vista } } },
  ))
}

export async function updateMyCollaboratorProfile(
  payload: CollaboratorProfilePatch,
): Promise<CollaboratorProfileDto> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/profile',
    { body: payload },
  ))
}

export function getMyCollaboratorRequests(page = 1): Promise<CollaboratorRequestsPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/requests',
    { params: { query: { page, page_size: 50 } } },
  ))
}

export function getMyCollaboratorRequest(id: string): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/requests/{request_id}',
    { params: { path: { request_id: id } } },
  ))
}

export async function acceptMyCollaboratorRequest(
  id: string,
  payload?: components['schemas']['CollaboratorRequestAcceptRequest'],
): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/accept',
    {
      params: { path: { request_id: id } },
      ...(payload ? { body: payload } : {}),
    },
  ))
}

export async function rejectMyCollaboratorRequest(
  id: string, motivo: string,
): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reject',
    { params: { path: { request_id: id } }, body: { motivo } },
  ))
}

export async function completeMyCollaboratorRequest(id: string): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/complete',
    { params: { path: { request_id: id } } },
  ))
}

export async function cancelMyCollaboratorAppointment(
  id: string,
  motivo: string,
): Promise<CollaboratorRequestDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/cancel',
    { params: { path: { request_id: id } }, body: { motivo } },
  ))
}

export async function proposeMyCollaboratorReschedule(
  id: string,
  payload: { fecha_local: string; motivo: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reschedule',
    { params: { path: { request_id: id } }, body: payload },
  ))
}

export async function respondMyCollaboratorReschedule(
  id: string,
  proposalId: string,
  payload: { aceptar: boolean; motivo?: string },
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reschedule/{proposal_id}/respond',
    { params: { path: { request_id: id, proposal_id: proposalId } }, body: payload },
  ))
}

export async function withdrawMyCollaboratorReschedule(
  id: string,
  proposalId: string,
): Promise<MarketplaceRescheduleProposalDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/requests/{request_id}/reschedule/{proposal_id}/withdraw',
    { params: { path: { request_id: id, proposal_id: proposalId } } },
  ))
}

export function getMyCollaboratorServices(page = 1, activeOnly = false): Promise<CollaboratorServicesPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/collaborators/me/services',
    { params: { query: { page, page_size: 100, active_only: activeOnly } } },
  ))
}

export async function createMyCollaboratorService(
  payload: CollaboratorServiceInput, idempotencyKey: string,
): Promise<CollaboratorServiceDto> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/collaborators/me/services',
    { params: { header: { 'Idempotency-Key': idempotencyKey } }, body: payload },
  ))
}

export async function updateMyCollaboratorService(
  id: string, payload: Partial<CollaboratorServiceInput & { activo: boolean }>,
): Promise<CollaboratorServiceDto> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/services/{service_id}',
    { params: { path: { service_id: id } }, body: payload },
  ))
}
