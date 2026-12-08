import { hoyEcuador } from '@/lib/fecha-ecuador'
import { apiClient } from './client'
import type { components, paths } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

type Schemas = components['schemas']
type CompanyNotification = Schemas['NotificationItem']
export type ApiNotification = Omit<CompanyNotification, 'empresa_id'> & Partial<Pick<CompanyNotification, 'empresa_id'>>
export type NotificationList = Pick<Schemas['NotificationListResponse'], 'next_cursor'>
  & Partial<Pick<Schemas['NotificationListResponse'], 'unread_count'>>
  & { items: ApiNotification[] }

export type NotificationPageQuery = NonNullable<paths['/api/v1/notifications']['get']['parameters']['query']>
export type CollaboratorNotificationCategory = Schemas['CollaboratorNotificationCategory']
export type CollaboratorNotificationFrequency = Schemas['CollaboratorNotificationFrequency']
export type CollaboratorNotificationPreference = Schemas['CollaboratorNotificationPreference']
export type CollaboratorNotificationPreferences = Schemas['CollaboratorNotificationPreferencesResponse']
export type CollaboratorNotificationRead = Schemas['CollaboratorNotificationReadResponse']
export type ReminderProcessing = Schemas['ProcessRemindersResponse']

export function getNotifications(query: NotificationPageQuery = {}): Promise<NotificationList> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/notifications', {
    params: { query: { cursor: query.cursor, limit: query.limit } },
  }))
}

export async function markNotificationRead(id: string): Promise<Schemas['MarkNotificationReadResponse']> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/notifications/{notification_id}/read',
    { params: { path: { notification_id: id } } },
  ))
}

export function getCollaboratorNotificationPreferences(): Promise<CollaboratorNotificationPreferences> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/notification-preferences'))
}

export async function updateCollaboratorNotificationPreference(
  category: CollaboratorNotificationCategory,
  patch: Partial<Pick<CollaboratorNotificationPreference, 'correo_activo' | 'frecuencia'>>,
): Promise<CollaboratorNotificationPreference> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/notification-preferences/{category}',
    { params: { path: { category } }, body: patch },
  ))
}

export function getCollaboratorNotifications(query: NotificationPageQuery = {}): Promise<NotificationList> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/collaborators/me/notifications', {
    params: { query: { cursor: query.cursor, limit: query.limit } },
  }))
}

export async function markCollaboratorNotificationRead(id: string): Promise<CollaboratorNotificationRead> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/collaborators/me/notifications/{notification_id}/read',
    { params: { path: { notification_id: id } } },
  ))
}

export function processTaxReminders(asOf = hoyEcuador()): Promise<ReminderProcessing> {
  return getCompanyOpenApiResponse(() => apiClient.POST('/api/v1/notifications/reminders/process', {
    params: { query: { as_of: asOf } },
  }))
}
