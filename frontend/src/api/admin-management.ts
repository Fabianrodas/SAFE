import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { AccountDeletionRequest, AccountDeletionRequestState, AdminApplicationActivationResendResult, AdminApplicationDetail, AdminApplicationReviewInput, AdminApplicationReviewResult, AdminApplicationsPage, AdminApplicationsQuery, AdminAuthorization, AdminDeletionDecision, AdminDeletionRequestsPage, AdminManagedCollaborator, AdminManagedCollaboratorsQuery, AdminManagedCompaniesPage, AdminManagedCompaniesQuery, AdminManagedUser, AdminManagedUsersQuery, AdminManagementPage } from './public'

export function getAdminManagedUsers(
  input: AdminManagedUsersQuery = {},
): Promise<AdminManagementPage<AdminManagedUser>> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/management/users',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
          sin_empresa: input.withoutCompany ? true : undefined,
        },
      },
    },
  ))
}

export function getAdminManagedCompanies(
  input: AdminManagedCompaniesQuery = {},
): Promise<AdminManagedCompaniesPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/management/companies',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
        },
      },
    },
  ))
}

export function getAdminManagedCollaborators(
  input: AdminManagedCollaboratorsQuery = {},
): Promise<AdminManagementPage<AdminManagedCollaborator>> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/management/collaborators',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado_cuenta: input.accountState,
          estado_perfil: input.profileState,
        },
      },
    },
  ))
}

export function getAdminApplications(
  input: AdminApplicationsQuery = {},
): Promise<AdminApplicationsPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/applications',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
          orden: input.order,
        },
      },
    },
  ))
}

export function getAdminApplication(id: string): Promise<AdminApplicationDetail> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/applications/{application_id}',
    { params: { path: { application_id: id } } },
  ))
}

export async function reviewAdminApplication(
  id: string,
  input: AdminApplicationReviewInput,
): Promise<AdminApplicationReviewResult> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/applications/{application_id}/review',
    { params: { path: { application_id: id } }, body: input },
  ))
}

export async function resendAdminApplicationActivation(
  id: string,
): Promise<AdminApplicationActivationResendResult> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/applications/{application_id}/activation/resend',
    { params: { path: { application_id: id } } },
  ))
}

export async function stepUpAdminAuthorization(code: string): Promise<AdminAuthorization> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/step-up',
    { body: { code } },
  ))
}

export async function getAdminAuthorization(): Promise<AdminAuthorization> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/admin/me/authorization'))
}

export async function updateAdminManagedUserState(
  userId: string,
  state: 'ACTIVO' | 'SUSPENDIDO',
): Promise<{ id: string; estado: 'ACTIVO' | 'SUSPENDIDO' }> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/admin/management/users/{user_id}/state',
    { params: { path: { user_id: userId } }, body: { estado: state } },
  ))
}

export function getAdminDeletionRequests(input: {
  page?: number
  pageSize?: number
  q?: string
  state?: AccountDeletionRequestState
} = {}): Promise<AdminDeletionRequestsPage> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/admin/deletion-requests',
    {
      params: {
        query: {
          page: input.page ?? 1,
          page_size: input.pageSize ?? 10,
          q: input.q?.trim() || undefined,
          estado: input.state,
        },
      },
    },
  ))
}

export function resolveAdminDeletionRequest(
  requestId: string,
  decision: AdminDeletionDecision,
  nota: string,
): Promise<AccountDeletionRequest> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/admin/deletion-requests/{request_id}/resolve',
    { params: { path: { request_id: requestId } }, body: { decision, nota } },
  ))
}
