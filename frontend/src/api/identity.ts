import { apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { AccountDeletionRequest, AccountPatch, AccountResponse, LoginResponse, MfaSetupResponse, PreferencePatch, RegistrationRequest, RegistrationResponse, UserPreferences } from './public'

export function registerAccount(payload: RegistrationRequest): Promise<RegistrationResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/register', { body: payload }))
}

export function verifyEmail(token: string): Promise<{ email_verified: true }> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/verify-email', { body: { token } }))
}

export function getCurrentUser(): Promise<LoginResponse> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/auth/me'))
}

export async function getAccountDeletionRequest(): Promise<AccountDeletionRequest | null> {
  const result = await getCompanyOpenApiResponse<{ solicitud: AccountDeletionRequest | null }>(() => apiClient.GET('/api/v1/account/deletion-request'))
  return result.solicitud ?? null
}

export async function createAccountDeletionRequest(motivo?: string): Promise<AccountDeletionRequest> {
  const result = await getCompanyOpenApiResponse<{ solicitud: AccountDeletionRequest | null }>(() => apiClient.POST(
    '/api/v1/account/deletion-request',
    { body: { confirmacion: 'ELIMINAR', motivo: motivo?.trim() || null } },
  ))
  if (!result.solicitud) throw new Error('No pudimos registrar la solicitud. Intenta nuevamente.')
  return result.solicitud
}

export async function cancelAccountDeletionRequest(): Promise<AccountDeletionRequest> {
  const result = await getCompanyOpenApiResponse<{ solicitud: AccountDeletionRequest | null }>(() => apiClient.POST('/api/v1/account/deletion-request/cancel'))
  if (!result.solicitud) throw new Error('No pudimos cancelar la solicitud. Intenta nuevamente.')
  return result.solicitud
}

export async function loginAccount(
  correo: string,
  password: string,
  recordarme: boolean,
  mfaCode?: string,
): Promise<LoginResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/auth/login', {
    body: { correo, password, recordarme, mfa_code: mfaCode },
  }))
}

export async function logoutAccount(): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/logout'))
}

export async function updateAccount(payload: AccountPatch): Promise<AccountResponse> {
  const { email, ...editable } = payload
  return getCompanyOpenApiResponse(() => apiClient.PATCH('/api/v1/account', {
    body: { ...editable, ...(email === undefined ? {} : { correo: email }) },
  }))
}

export function getAccountPreferences(): Promise<UserPreferences> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/account/preferences'))
}

export async function updateAccountPreferences(payload: PreferencePatch): Promise<UserPreferences> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH('/api/v1/account/preferences', { body: payload }))
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/account/password/change', {
    body: { current_password: currentPassword, new_password: newPassword },
  }))
}

export async function requestPasswordReset(correo: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/password/forgot', {
    body: { correo },
  }))
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/password/reset', {
    body: { token, password },
  }))
}

export async function activateCollaboratorAccount(token: string, password: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/auth/activate-collaborator', {
    body: { token, password },
  }))
}

export async function setupMfa(password: string): Promise<MfaSetupResponse> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/account/mfa/setup', { body: { password } }))
}

export async function enableMfa(code: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.POST('/api/v1/account/mfa/enable', { body: { code } }))
}

export async function disableMfa(code: string, password: string): Promise<void> {
  await getCompanyOpenApiResponse<void>(() => apiClient.DELETE('/api/v1/account/mfa', {
    body: { code, password },
  }))
}
