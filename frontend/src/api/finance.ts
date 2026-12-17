import { apiClient, getTabCompanyId } from './client'
import { createCompanyRequests } from './company-requests'
import type { components } from './generated/schema'
import { getCompanyOpenApiResponse } from './response'

export type FinancialUsage = components['schemas']['FinancialUsageResponse']
export type FinancialInputSchema = components['schemas']['FinancialInputSchema']
export type FinancialConceptInput = FinancialInputSchema['conceptos'][number]
export type FinancialDraftResponseDto = components['schemas']['FinancialDraftResponse']
export type FinancialDraftRecord = Omit<
  FinancialDraftResponseDto,
  'revision_borrador' | 'periodo_cerrado' | 'sin_actividad' | 'cierre_completo' | 'calidad_datos'
> & {
  revision_borrador?: number
  periodo_cerrado?: boolean
  sin_actividad?: boolean
  cierre_completo?: boolean
  calidad_datos?: FinancialDraftResponseDto['calidad_datos']
}
export type ConfirmedFinancialRecord = FinancialDraftRecord & {
  indicadores: PersistedFinancialIndicator[]
}
export type FinancialRecordVersion = components['schemas']['FinancialRecordVersionResponse']
export type CompanyFinancialIndicatorCatalogItem = components['schemas']['FinancialIndicatorCatalogItem']
export type CompanyFinancialIndicatorCatalog = components['schemas']['FinancialIndicatorCatalogResponse']
export type FinancialIndicatorSnapshot = components['schemas']['FinancialIndicatorHistoryItemResponse']
export type PersistedFinancialIndicator = components['schemas']['FinancialIndicatorResponse']
export type FinancialIndicatorComparison = components['schemas']['FinancialIndicatorComparisonResponse']
export type FinancialPeriodView = components['schemas']['FinancialPeriodViewResponse']
export type FinancialIndicatorHistoryRecord = components['schemas']['FinancialIndicatorHistoryResponse']
export type CompanyDashboard = components['schemas']['CompanyDashboardResponse']
export type CompanyDiagnostic = components['schemas']['CompanyDiagnosticResponse']
export type CompanyDashboardObligation = CompanyDashboard['obligations']['items'][number]
type FinancialDraftRequestDto = components['schemas']['FinancialDraftRequest']
export type SaveFinancialDraft = Omit<FinancialDraftRequestDto, 'sin_actividad' | 'observaciones'> & {
  sin_actividad?: boolean
  observaciones: string | null
}

function financialDraftView(dto: FinancialDraftResponseDto): FinancialDraftRecord {
  const { revision_borrador, ...record } = dto
  return revision_borrador === null ? record : { ...record, revision_borrador }
}

const usageRequests = createCompanyRequests<FinancialUsage>()
const recordListRequests = createCompanyRequests<FinancialDraftRecord[]>()
const recordRequests = createCompanyRequests<FinancialDraftRecord>()
const recordHistoryRequests = createCompanyRequests<FinancialRecordVersion[]>()
const indicatorRequests = createCompanyRequests<PersistedFinancialIndicator[]>()
const comparisonRequests = createCompanyRequests<FinancialIndicatorComparison>()
const periodViewRequests = createCompanyRequests<FinancialPeriodView>()
const indicatorHistoryRequests = createCompanyRequests<FinancialIndicatorHistoryRecord[]>()
const dashboardRequests = createCompanyRequests<CompanyDashboard>()

export function getFinancialUsage(companyId: string): Promise<FinancialUsage> {
  return usageRequests.read(companyId, 'usage', () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-usage',
    { params: { path: { company_id: companyId } } },
  )))
}

export function getMyFinancialInputSchema(): Promise<FinancialInputSchema> {
  return getCompanyOpenApiResponse(() => apiClient.GET('/api/v1/me/financial-input-schema'))
}

export function getCompanyDashboard(companyId: string): Promise<CompanyDashboard> {
  return dashboardRequests.read(companyId, 'dashboard', () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/dashboard',
    { params: { path: { company_id: companyId } } },
  )))
}

export function getCompanyDiagnostic(companyId: string): Promise<CompanyDiagnostic> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/diagnostic',
    { params: { path: { company_id: companyId } } },
  ))
}

export function getMyFinancialRecords(): Promise<FinancialDraftRecord[]> {
  const companyId = getTabCompanyId()
  return recordListRequests.read(companyId, 'list', async () => {
    const records = await getCompanyOpenApiResponse<FinancialDraftResponseDto[]>(() =>
      apiClient.GET('/api/v1/me/financial-records'),
    )
    return records.map(financialDraftView)
  })
}

export function getCompanyFinancialDraft(companyId: string, draftId: string): Promise<FinancialDraftRecord> {
  return recordRequests.read(companyId, `draft:${draftId}`, async () => financialDraftView(
    await getCompanyOpenApiResponse<FinancialDraftResponseDto>(() => apiClient.GET(
      '/api/v1/companies/{company_id}/financial-drafts/{draft_id}',
      { params: { path: { company_id: companyId, draft_id: draftId } } },
    )),
  ))
}

export function getCompanyFinancialRecord(companyId: string, recordId: string): Promise<FinancialDraftRecord> {
  return recordRequests.read(companyId, `record:${recordId}`, async () => financialDraftView(
    await getCompanyOpenApiResponse<FinancialDraftResponseDto>(() => apiClient.GET(
      '/api/v1/companies/{company_id}/financial-records/{record_id}',
      { params: { path: { company_id: companyId, record_id: recordId } } },
    )),
  ))
}

export function getCompanyFinancialRecordHistory(
  companyId: string,
  recordId: string,
): Promise<FinancialRecordVersion[]> {
  return recordHistoryRequests.read(companyId, recordId, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-records/{record_id}/history',
    { params: { path: { company_id: companyId, record_id: recordId } } },
  )))
}

export function getCompanyFinancialIndicators(
  companyId: string,
  recordId: string,
): Promise<PersistedFinancialIndicator[]> {
  return indicatorRequests.read(companyId, recordId, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-records/{record_id}/indicators',
    { params: { path: { company_id: companyId, record_id: recordId } } },
  )))
}

export function getCompanyFinancialIndicatorCatalog(
  companyId: string,
): Promise<CompanyFinancialIndicatorCatalog> {
  return getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-indicator-catalog',
    { params: { path: { company_id: companyId } } },
  ))
}

export function getCompanyFinancialRecordComparison(
  companyId: string,
  recordAId: string,
  recordBId: string,
): Promise<FinancialIndicatorComparison> {
  const resource = `comparison:${recordAId}:${recordBId}`
  return comparisonRequests.read(companyId, resource, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-record-comparison',
    { params: { path: { company_id: companyId }, query: { record_a_id: recordAId, record_b_id: recordBId } } },
  )))
}

export function getCompanyFinancialPeriodView(
  companyId: string,
  vista: FinancialPeriodView['vista'],
  corte: string,
  referencia?: string,
): Promise<FinancialPeriodView> {
  const resource = `period-view:${vista}:${corte}:${referencia ?? ''}`
  return periodViewRequests.read(companyId, resource, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-period-view',
    { params: { path: { company_id: companyId }, query: { vista, corte, ...(referencia ? { referencia } : {}) } } },
  )))
}

export function getCompanyFinancialIndicatorHistory(
  companyId: string,
  limit = 12,
): Promise<FinancialIndicatorHistoryRecord[]> {
  return indicatorHistoryRequests.read(companyId, `history:${limit}`, () => getCompanyOpenApiResponse(() => apiClient.GET(
    '/api/v1/companies/{company_id}/financial-indicator-history',
    { params: { path: { company_id: companyId }, query: { limit } } },
  )))
}

export async function saveCompanyFinancialDraft(
  companyId: string,
  payload: SaveFinancialDraft,
): Promise<FinancialDraftRecord> {
  const result = await getCompanyOpenApiResponse<FinancialDraftResponseDto>(() => apiClient.PUT(
    '/api/v1/companies/{company_id}/financial-drafts',
    { params: { path: { company_id: companyId } }, body: { ...payload, sin_actividad: payload.sin_actividad ?? false } },
  ))
  recordListRequests.invalidate(companyId)
  recordRequests.invalidate(companyId)
  return financialDraftView(result)
}

export async function confirmCompanyFinancialRecord(
  companyId: string,
  draftId: string,
): Promise<ConfirmedFinancialRecord> {
  const result = await getCompanyOpenApiResponse<components['schemas']['ConfirmedFinancialRecordResponse']>(() =>
    apiClient.POST(
      '/api/v1/companies/{company_id}/financial-drafts/{draft_id}/confirm',
      { params: { path: { company_id: companyId, draft_id: draftId } } },
    ),
  )
  recordListRequests.invalidate(companyId)
  recordRequests.invalidate(companyId)
  indicatorRequests.invalidate(companyId)
  recordHistoryRequests.invalidate(companyId)
  indicatorHistoryRequests.invalidate(companyId)
  comparisonRequests.invalidate(companyId)
  dashboardRequests.invalidate(companyId)
  return { ...financialDraftView(result), indicadores: result.indicadores }
}

export async function getMainIndicators(companyId: string): Promise<string[]> {
  const result = await getCompanyOpenApiResponse<components['schemas']['MainIndicatorsResponse']>(() => apiClient.GET(
    '/api/v1/companies/{company_id}/main-indicators',
    { params: { path: { company_id: companyId } } },
  ))
  return result.codigos
}

export async function saveMainIndicators(companyId: string, codigos: string[]): Promise<string[]> {
  const result = await getCompanyOpenApiResponse<components['schemas']['MainIndicatorsResponse']>(() => apiClient.PUT(
    '/api/v1/companies/{company_id}/main-indicators',
    { params: { path: { company_id: companyId } }, body: { codigos } },
  ))
  return result.codigos
}
