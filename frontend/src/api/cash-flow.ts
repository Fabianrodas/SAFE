import { ApiRequestError, apiClient } from './client'
import { getCompanyOpenApiResponse } from './response'
import type { CashExecutionRecord, CashFlowResponse, CashMovementFilters, CashMovementRecord, CashMovementWrite, CashOpeningBalanceRecord, CashSettlementWrite } from './public'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

function cashFlowPath(companyId: string): string {
  return `/companies/${encodeURIComponent(companyId)}/cash-flow`
}

function cashFlowQuery(filters: CashMovementFilters): string {
  const query = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value) })
  const encoded = query.toString()
  return encoded ? `?${encoded}` : ''
}

export function getCompanyCashFlow(companyId: string, filters: CashMovementFilters = {}): Promise<CashFlowResponse> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/cash-flow',
    { params: { path: { company_id: companyId }, query: filters } },
  ))
}

export function setCashOpeningBalance(
  companyId: string,
  payload: { monto: string; fecha_corte: string; revision?: number },
): Promise<CashOpeningBalanceRecord> {
  return getCompanyOpenApiResponse(() => apiClient.PUT(
    '/api/v1/companies/{company_id}/cash-flow/opening-balance',
    { params: { path: { company_id: companyId } }, body: payload },
  ))
}

export function createCashMovement(companyId: string, payload: CashMovementWrite): Promise<CashMovementRecord> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/cash-flow/movements',
    { params: { path: { company_id: companyId } }, body: { ...payload, moneda: payload.moneda ?? 'USD' } },
  ))
}

export function updateCashMovement(
  companyId: string,
  movementId: string,
  payload: CashMovementWrite & { revision: number },
): Promise<CashMovementRecord> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}',
    { params: { path: { company_id: companyId, movement_id: movementId } }, body: { ...payload, moneda: payload.moneda ?? 'USD' } },
  ))
}

export function cancelCashMovement(companyId: string, movementId: string, revision: number): Promise<CashMovementRecord> {
  return getCompanyOpenApiResponse(() => apiClient.PATCH(
    '/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/cancel',
    { params: { path: { company_id: companyId, movement_id: movementId } }, body: { revision } },
  ))
}

export function recordCashSettlement(
  companyId: string,
  movementId: string,
  payload: CashSettlementWrite,
): Promise<CashExecutionRecord> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/settlements',
    { params: { path: { company_id: companyId, movement_id: movementId } }, body: payload },
  ))
}

export function reverseCashSettlement(
  companyId: string,
  movementId: string,
  executionId: string,
  payload: { fecha_efectiva: string },
): Promise<CashExecutionRecord> {
  return getCompanyOpenApiResponse(() => apiClient.POST(
    '/api/v1/companies/{company_id}/cash-flow/movements/{movement_id}/settlements/{execution_id}/reverse',
    { params: { path: { company_id: companyId, movement_id: movementId, execution_id: executionId } }, body: payload },
  ))
}

export async function exportCompanyCashFlow(companyId: string, filters: CashMovementFilters = {}): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${cashFlowPath(companyId)}/export.csv${cashFlowQuery(filters)}`, {
      credentials: 'include',
      headers: { Accept: 'text/csv' },
    })
  } catch {
    throw new ApiRequestError('No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.', 'NETWORK_ERROR', 0)
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null)
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiRequestError(error?.message ?? 'No pudimos exportar la caja.', error?.code ?? 'REQUEST_FAILED', response.status)
  }
  return response.blob()
}
