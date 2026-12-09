import { createAdminNormativeRecord as createAdminNormativeRecordFromOpenApi, createAdminMasterRecord as createAdminMasterRecordFromOpenApi, createAdminSimulationRecord as createAdminSimulationRecordFromOpenApi, getAdminNormativeCatalog as getAdminNormativeCatalogFromOpenApi, getAdminMasterCatalog as getAdminMasterCatalogFromOpenApi, getAdminSimulationCatalog as getAdminSimulationCatalogFromOpenApi, publishAdminNormativeRule as publishAdminNormativeRuleFromOpenApi, reviewAdminNormativeRule as reviewAdminNormativeRuleFromOpenApi, submitAdminNormativeRuleReview as submitAdminNormativeRuleReviewFromOpenApi, updateAdminMasterRecord as updateAdminMasterRecordFromOpenApi, updateAdminSimulationRecord as updateAdminSimulationRecordFromOpenApi, updateAdminNormativeRecord as updateAdminNormativeRecordFromOpenApi } from './admin'
import type { AdminMasterCollection, AdminNormativeCollection, AdminSimulationCollection, AdminSimulationWrite as AdminSimulationWriteFromOpenApi } from './admin'
import type { AdminFinancialRecord, AdminMasterCatalog, AdminNormativeCatalog, AdminNormativeRecord, AdminSimulationCatalog, AdminSimulationRecord } from './public'

export function getAdminNormativeCatalog(): Promise<AdminNormativeCatalog> {
  return getAdminNormativeCatalogFromOpenApi() as Promise<AdminNormativeCatalog>
}

export function createAdminNormativeRecord(
  collection: AdminNormativeCollection,
  input: Record<string, unknown>,
): Promise<AdminNormativeRecord> {
  return createAdminNormativeRecordFromOpenApi(collection, input) as Promise<AdminNormativeRecord>
}

export function updateAdminNormativeRecord(
  collection: AdminNormativeCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminNormativeRecord> {
  return updateAdminNormativeRecordFromOpenApi(collection, id, input) as Promise<AdminNormativeRecord>
}

export function submitAdminNormativeRuleReview(
  id: string,
  input: { motivo: string },
): Promise<AdminNormativeRecord> {
  return submitAdminNormativeRuleReviewFromOpenApi(id, input) as Promise<AdminNormativeRecord>
}

export function reviewAdminNormativeRule(
  id: string,
  input: {
    decision: 'APROBAR' | 'DEVOLVER'
    formula_fecha_validada: boolean
    formula_monto_validada: boolean
    motivo: string
  },
): Promise<AdminNormativeRecord> {
  return reviewAdminNormativeRuleFromOpenApi(id, input) as Promise<AdminNormativeRecord>
}

export function publishAdminNormativeRule(
  id: string,
  input: { motivo: string },
): Promise<AdminNormativeRecord> {
  return publishAdminNormativeRuleFromOpenApi(id, input) as Promise<AdminNormativeRecord>
}

export function getAdminMasterCatalog(): Promise<AdminMasterCatalog> {
  return getAdminMasterCatalogFromOpenApi() as unknown as Promise<AdminMasterCatalog>
}

export async function createAdminMasterCatalogRecord(
  collection: AdminMasterCollection,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecord> {
  return createAdminMasterRecordFromOpenApi(collection, input) as Promise<AdminFinancialRecord>
}

export async function updateAdminMasterCatalogRecord(
  collection: AdminMasterCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminFinancialRecord> {
  return updateAdminMasterRecordFromOpenApi(collection, id, input) as Promise<AdminFinancialRecord>
}

export function getAdminSimulationCatalog(): Promise<AdminSimulationCatalog> {
  return getAdminSimulationCatalogFromOpenApi() as unknown as Promise<AdminSimulationCatalog>
}

export async function createAdminSimulationRecord(
  collection: AdminSimulationCollection,
  input: Record<string, unknown>,
): Promise<AdminSimulationRecord> {
  return createAdminSimulationRecordFromOpenApi(
    collection,
    input as unknown as AdminSimulationWriteFromOpenApi,
  ) as Promise<AdminSimulationRecord>
}

export async function updateAdminSimulationRecord(
  collection: AdminSimulationCollection,
  id: string,
  input: Record<string, unknown>,
): Promise<AdminSimulationRecord> {
  return updateAdminSimulationRecordFromOpenApi(
    collection,
    id,
    input as unknown as AdminSimulationWriteFromOpenApi,
  ) as Promise<AdminSimulationRecord>
}
