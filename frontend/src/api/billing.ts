import { apiClient, getTabCompanyId } from './client'
import { createCompanyRequests } from './company-requests'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type PublicPlan = components['schemas']['PublicPlanResponse']
export type MyEntitlements = components['schemas']['EntitlementsResponse']
export type MySubscription = components['schemas']['SubscriptionResponse']
export type PaymentHistoryRecord = components['schemas']['PaymentHistoryResponse']

export function getPublicPlans(): Promise<PublicPlan[]> {
  return getCompanyOpenApiResponse<PublicPlan[]>(() => apiClient.GET('/api/v1/public/plans'))
}

export function getMyEntitlements(): Promise<MyEntitlements> {
  return getCompanyOpenApiResponse<MyEntitlements>(() => apiClient.GET('/api/v1/me/entitlements'))
}

export function getMySubscription(): Promise<MySubscription> {
  return getCompanyOpenApiResponse<MySubscription>(() => apiClient.GET('/api/v1/me/subscription'))
}

export function setSubscriptionRenewal(enabled: boolean): Promise<MySubscription> {
  return getCompanyOpenApiResponse<MySubscription>(() => apiClient.PATCH('/api/v1/me/subscription/renewal', {
    body: { enabled },
  }))
}

export function cancelCurrentSubscription(reason?: string): Promise<MySubscription> {
  return getCompanyOpenApiResponse<MySubscription>(() => apiClient.POST('/api/v1/me/subscription/cancel', {
    body: { reason: reason?.trim() || null },
  }))
}

export function scheduleSubscriptionPlan(planCode: PublicPlan['codigo']): Promise<MySubscription> {
  return getCompanyOpenApiResponse<MySubscription>(() => apiClient.POST('/api/v1/me/subscription/change-plan', {
    body: { plan_code: planCode },
  }))
}

export function cancelScheduledSubscriptionPlan(): Promise<MySubscription> {
  return getCompanyOpenApiResponse<MySubscription>(() => apiClient.DELETE('/api/v1/me/subscription/change-plan'))
}

export type PaymentMethodRecord = components['schemas']['PaymentMethodResponse']
export type PaymentMethod = {
  id: string
  tipo: PaymentMethodRecord['tipo']
  marca: PaymentMethodRecord['marca']
  ultimosCuatro: string | null
  mesExpiracion: number
  anioExpiracion: number
  predeterminado: boolean
  estado: PaymentMethodRecord['estado']
}

function mapPaymentMethods(records: PaymentMethodRecord[]): PaymentMethod[] {
  return records.map((method) => ({
    id: method.id,
    tipo: method.tipo,
    marca: method.marca,
    ultimosCuatro: method.ultimos_cuatro,
    mesExpiracion: method.mes_expiracion,
    anioExpiracion: method.anio_expiracion,
    predeterminado: method.predeterminado,
    estado: method.estado,
  }))
}

export function getMyPayments(): Promise<PaymentHistoryRecord[]> {
  return getCompanyOpenApiResponse<PaymentHistoryRecord[]>(() => apiClient.GET('/api/v1/me/payments'))
}

export async function createCheckoutIntent(
  planCode: PublicPlan['codigo'],
  idempotencyKey: string,
): Promise<PaymentHistoryRecord> {
  return getCompanyOpenApiResponse<PaymentHistoryRecord>(() => apiClient.POST(
    '/api/v1/me/subscription/checkout-intents',
    { params: { header: { 'Idempotency-Key': idempotencyKey } }, body: { plan_code: planCode } },
  ))
}

const paymentMethodsRequests = createCompanyRequests<PaymentMethod[]>()

export function getPaymentMethods(): Promise<PaymentMethod[]> {
  const companyId = getTabCompanyId()
  return paymentMethodsRequests.read(companyId, 'list', async () => {
    const records = await getCompanyOpenApiResponse<PaymentMethodRecord[]>(() =>
      apiClient.GET('/api/v1/me/payment-methods'),
    )
    return mapPaymentMethods(records)
  })
}

async function paymentMethodMutation(
  load: () => Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<PaymentMethod[]> {
  const companyId = getTabCompanyId()
  const records = await getCompanyOpenApiResponse<PaymentMethodRecord[]>(load)
  paymentMethodsRequests.invalidate(companyId)
  return mapPaymentMethods(records)
}

export function createPaymentMethod(card: {
  pan: string
  cvc: string
  month: number
  year: number
}): Promise<PaymentMethod[]> {
  return paymentMethodMutation(() => apiClient.POST('/api/v1/me/payment-methods', {
    body: {
      pan: card.pan.replace(/\s+/g, ''),
      cvc: card.cvc,
      mes_expiracion: card.month,
      anio_expiracion: card.year,
      tipo: 'Tarjeta de crédito',
    },
  }))
}

export function setDefaultPaymentMethod(id: string): Promise<PaymentMethod[]> {
  return paymentMethodMutation(() => apiClient.PATCH('/api/v1/me/payment-methods/{method_id}/default', {
    params: { path: { method_id: id } },
  }))
}

export function updatePaymentMethodExpiration(
  id: string,
  month: number,
  year: number,
): Promise<PaymentMethod[]> {
  return paymentMethodMutation(() => apiClient.PATCH('/api/v1/me/payment-methods/{method_id}/expiration', {
    params: { path: { method_id: id } },
    body: { mes_expiracion: month, anio_expiracion: year },
  }))
}

export function deletePaymentMethod(id: string): Promise<PaymentMethod[]> {
  return paymentMethodMutation(() => apiClient.DELETE('/api/v1/me/payment-methods/{method_id}', {
    params: { path: { method_id: id } },
  }))
}
