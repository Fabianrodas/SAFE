import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Download, Edit3, Plus, RefreshCcw } from 'lucide-react'
import {
  createAdminFinancialRecord,
  createAdminMasterCatalogRecord,
  createAdminNormativeRecord,
  createAdminSimulationRecord,
  getAdminAuthorization,
  getCompanyOnboardingCatalogs,
  getAdminFinancialCatalog,
  getAdminMasterCatalog,
  getAdminNormativeCatalog,
  getAdminSimulationCatalog,
  publishAdminNormativeRule,
  reviewAdminNormativeRule,
  stepUpAdminAuthorization,
  submitAdminNormativeRuleReview,
  updateAdminFinancialRecord,
  updateAdminMasterCatalogRecord,
  updateAdminNormativeRecord,
  updateAdminSimulationRecord,
  type AdminFinancialCatalog,
  type AdminFinancialCollection,
  type AdminMasterCatalog,
  type AdminMasterCollection,
  type AdminNormativeCatalog,
  type AdminNormativeCollection,
  type AdminSimulationCatalog,
  type AdminSimulationCollection,
  type CompanyOnboardingCatalogs,
} from '@/api/public'
import { COLLECTION_TABLE_NAME, useAdminData } from '@/portal/admin/data/AdminDataContext'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { AdminTabs } from '@/portal/admin/components/ui/AdminTabs'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { normalizeText, uniqueValues } from '@/portal/admin/lib/filtering'
import { displayValue, formatCompanySize, formatDate } from '@/portal/admin/lib/format'
import { etiqueta } from '@/portal/admin/lib/etiquetas'
import type { AdminData, AuditRecord, EntityRecord } from '@/portal/admin/types'
import { AdminParameterFormDialog } from './AdminParameterFormDialog'
import { AdminRuleWorkflowDialog, type RuleWorkflowAction } from './AdminRuleWorkflowDialog'
import { HealthMethodologyPanel } from './HealthMethodologyPanel'
import { getCollectionKey, getParameterRows } from './parameterUtils'
import { parameterGroups, type ColumnSchema, type ParameterEntityId, type ParameterEntitySchema } from './schemas'

type AreaId = 'tax' | 'indicators' | 'simulator' | 'catalogs'
type Area = { id: AreaId; label: string; description: string; entities: ParameterEntityId[] }

const areas: Area[] = [
  { id: 'tax', label: 'Tributarios', description: 'Obligaciones, normas, reglas de aplicabilidad y valores normativos.', entities: ['obligations', 'obligationRules', 'norms', 'normativeParams'] },
  { id: 'indicators', label: 'Indicadores', description: 'Conceptos financieros, fórmulas, indicadores y referencias por industria.', entities: ['financialConcepts', 'clusterConcepts', 'derivedMagnitudes', 'indicators', 'clusterIndicators', 'benchmarks'] },
  { id: 'simulator', label: 'Simulador', description: 'Escenarios, variables de entrada y resultados configurables.', entities: ['scenarios', 'scenarioVariables', 'scenarioResults'] },
  { id: 'catalogs', label: 'Otros catálogos', description: 'Catálogos maestros usados por reglas, perfiles y clasificaciones.', entities: ['industryClusters', 'economicActivities', 'corporateStructures', 'taxpayerTypes', 'professionalSpecialties'] },
]
const schemas = parameterGroups.flatMap((group) => group.entities)
const schemaById = (id: ParameterEntityId): ParameterEntitySchema => schemas.find((schema) => schema.id === id) ?? schemas[0]
const taxCollectionByEntity: Partial<Record<ParameterEntityId, AdminNormativeCollection>> = {
  norms: 'norms',
  obligations: 'obligations',
  obligationRules: 'rules',
  normativeParams: 'parameters',
}
const normativeTables = new Set(['norma_legal', 'obligacion', 'regla_obligacion', 'parametro_normativo'])
const financialTables = new Set(['concepto_financiero', 'cluster_concepto_financiero', 'magnitud_derivada', 'indicador', 'cluster_indicador', 'benchmark_indicador'])
const simulationTables = new Set(['escenario_simulacion', 'variable_escenario', 'resultado_escenario'])
const databaseCatalogTables = new Set([
  ...normativeTables,
  ...financialTables,
  ...simulationTables,
  'cluster_industria',
  'actividad_economica',
  'estructura_societaria',
  'tipo_contribuyente',
  'especialidad_profesional',
])
const tableByEntity: Partial<Record<ParameterEntityId, string>> = {
  scenarios: 'escenario_simulacion',
  scenarioVariables: 'variable_escenario',
  scenarioResults: 'resultado_escenario',
}
const financialCollectionByEntity: Partial<Record<ParameterEntityId, AdminFinancialCollection>> = {
  financialConcepts: 'concepts',
  clusterConcepts: 'cluster-concepts',
  derivedMagnitudes: 'magnitudes',
  indicators: 'indicators',
  clusterIndicators: 'cluster-indicators',
  benchmarks: 'benchmarks',
}
const masterCollectionByEntity: Partial<Record<ParameterEntityId, AdminMasterCollection>> = {
  industryClusters: 'clusters', economicActivities: 'activities', corporateStructures: 'structures',
  taxpayerTypes: 'taxpayer-types', professionalSpecialties: 'specialties',
}

function nextDatabaseVersionDate(catalog: AdminNormativeCatalog | null, entityId: ParameterEntityId, row?: EntityRecord): string {
  if (!catalog?.current_date) return ''
  const dates = [catalog.current_date]
  const active = (records: AdminNormativeCatalog[keyof Pick<AdminNormativeCatalog, 'rules' | 'parameters'>]) =>
    records.filter((item) => item.activo === true)
  if (entityId === 'normativeParams') {
    const related = active(catalog.parameters).filter((item) => !row || item.codigo === row.codigo)
    dates.push(...related.map((item) => String(item.vigente_desde ?? '')).filter(Boolean))
  } else if (entityId === 'obligationRules') {
    const related = active(catalog.rules).filter((item) =>
      item.estado_publicacion === 'PUBLICADA'
      && (!row || (item.obligacion_id === row.obligacion_id && item.prioridad === row.prioridad)),
    )
    dates.push(...related.map((item) => String(item.vigente_desde ?? '')).filter(Boolean))
  }
  dates.sort()
  const latest = dates[dates.length - 1] ?? catalog.current_date
  const day = new Date(`${latest}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'No pudimos completar la operación. Intenta nuevamente.'
}

function relationLabel(data: AdminData, relation: ParameterEntityId | 'modules' | undefined, id: unknown, labelKey = 'nombre') {
  if (!relation || !id) return '—'
  if (relation === 'modules') return data.modules.find((item) => item.codigo === id)?.nombre ?? String(id)
  const row = getParameterRows(data, relation).find((item) => item.id === id)
  return row ? String(row[labelKey] ?? row.codigo ?? row.id) : String(id)
}

function displayCell(row: EntityRecord, column: ColumnSchema, data: AdminData) {
  const value = row[column.key]
  const secondary = column.secondaryKey ? row[column.secondaryKey] : undefined
  if (column.type === 'status') return <AdminStatusBadge status={typeof value === 'boolean' ? (value ? 'ACTIVO' : 'INACTIVO') : String(value ?? '—')} />
  if (column.type === 'boolean') return value ? 'Sí' : 'No'
  if (column.type === 'date') return formatDate(String(value ?? ''))
  if (column.type === 'relation') return relationLabel(data, column.relationTo, value, column.labelKey)
  if (column.key === 'tamano_empresa' || column.key === 'banda_tamano') return formatCompanySize(value)
  const legible = (key: string, raw: unknown) => key.includes('codigo') ? displayValue(raw) : etiqueta(displayValue(raw))
  return secondary
    ? <div><strong>{legible(column.key, value)}</strong><small>{legible(column.secondaryKey ?? '', secondary)}</small></div>
    : legible(column.key, value)
}

/**
 * El nombre es la columna principal y el código pasa debajo como dato secundario:
 * se lee "Declaración de IVA" en lugar de "IVA_MENSUAL".
 */
function nombrePrimero(columns: ColumnSchema[]): ColumnSchema[] {
  const codigo = columns.find((column) => column.key === 'codigo')
  const nombre = columns.find((column) => column.key === 'nombre')
  if (!codigo || !nombre) return columns
  // Si el nombre ya muestra su descripción debajo, el código va al final como referencia.
  if (nombre.secondaryKey) return [nombre, ...columns.filter((column) => column !== nombre && column !== codigo), codigo]
  return columns
    .filter((column) => column !== codigo)
    .map((column) => column === nombre ? { ...nombre, secondaryKey: 'codigo' } : column)
}

export function AdminParametersScreen() {
  const { data: seedData } = useAdminData()
  const [normativeCatalog, setNormativeCatalog] = useState<AdminNormativeCatalog | null>(null)
  const [financialCatalog, setFinancialCatalog] = useState<AdminFinancialCatalog | null>(null)
  const [simulationCatalog, setSimulationCatalog] = useState<AdminSimulationCatalog | null>(null)
  const [companyCatalog, setCompanyCatalog] = useState<CompanyOnboardingCatalogs | null>(null)
  const [masterCatalog, setMasterCatalog] = useState<AdminMasterCatalog | null>(null)
  const [masterLoading, setMasterLoading] = useState(true)
  const [masterError, setMasterError] = useState('')
  const [companyCatalogLoading, setCompanyCatalogLoading] = useState(true)
  const [companyCatalogError, setCompanyCatalogError] = useState('')
  const [taxLoading, setTaxLoading] = useState(true)
  const [taxError, setTaxError] = useState('')
  const [financialLoading, setFinancialLoading] = useState(true)
  const [financialError, setFinancialError] = useState('')
  const [simulationLoading, setSimulationLoading] = useState(true)
  const [simulationError, setSimulationError] = useState('')
  const [areaId, setAreaId] = useState<AreaId>('tax')
  const [entityByArea, setEntityByArea] = useState<Record<AreaId, ParameterEntityId>>({ tax: 'obligations', indicators: 'indicators', simulator: 'scenarios', catalogs: 'industryClusters' })
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [editing, setEditing] = useState<EntityRecord | null | undefined>()
  const [ruleWorkflow, setRuleWorkflow] = useState<{ row: EntityRecord; action: RuleWorkflowAction } | null>(null)
  const [auditSearch, setAuditSearch] = useState('')
  const deferredAuditSearch = useDeferredValue(auditSearch)
  const [auditAction, setAuditAction] = useState('Todos')
  const [auditTable, setAuditTable] = useState('Todos')
  const reloadNormativeCatalog = useCallback(async () => {
    setTaxLoading(true)
    setTaxError('')
    setNormativeCatalog(null)
    try {
      setNormativeCatalog(await getAdminNormativeCatalog())
    } catch (error) {
      setTaxError(errorMessage(error))
    } finally {
      setTaxLoading(false)
    }
  }, [])
  const reloadFinancialCatalog = useCallback(async () => {
    setFinancialLoading(true)
    setFinancialError('')
    setFinancialCatalog(null)
    try {
      setFinancialCatalog(await getAdminFinancialCatalog())
    } catch (error) {
      setFinancialError(errorMessage(error))
    } finally {
      setFinancialLoading(false)
    }
  }, [])
  const reloadSimulationCatalog = useCallback(async () => {
    setSimulationLoading(true)
    setSimulationError('')
    setSimulationCatalog(null)
    try {
      setSimulationCatalog(await getAdminSimulationCatalog())
    } catch (error) {
      setSimulationError(errorMessage(error))
    } finally {
      setSimulationLoading(false)
    }
  }, [])
  const reloadCompanyCatalog = useCallback(async () => {
    setCompanyCatalogLoading(true)
    setCompanyCatalogError('')
    setCompanyCatalog(null)
    try {
      setCompanyCatalog(await getCompanyOnboardingCatalogs())
    } catch (error) {
      setCompanyCatalogError(errorMessage(error))
    } finally {
      setCompanyCatalogLoading(false)
    }
  }, [])
  const reloadMasterCatalog = useCallback(async () => {
    setMasterLoading(true)
    setMasterError('')
    try { setMasterCatalog(await getAdminMasterCatalog()) }
    catch (error) { setMasterError(errorMessage(error)) }
    finally { setMasterLoading(false) }
  }, [])
  useEffect(() => {
    let mounted = true
    getAdminNormativeCatalog()
      .then((catalog) => { if (mounted) setNormativeCatalog(catalog) })
      .catch((error: unknown) => { if (mounted) setTaxError(errorMessage(error)) })
      .finally(() => { if (mounted) setTaxLoading(false) })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    let mounted = true
    getCompanyOnboardingCatalogs()
      .then((catalog) => { if (mounted) setCompanyCatalog(catalog) })
      .catch((error: unknown) => { if (mounted) setCompanyCatalogError(errorMessage(error)) })
      .finally(() => { if (mounted) setCompanyCatalogLoading(false) })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    let mounted = true
    getAdminFinancialCatalog()
      .then((catalog) => { if (mounted) setFinancialCatalog(catalog) })
      .catch((error: unknown) => { if (mounted) setFinancialError(errorMessage(error)) })
      .finally(() => { if (mounted) setFinancialLoading(false) })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    let mounted = true
    getAdminSimulationCatalog()
      .then((catalog) => { if (mounted) setSimulationCatalog(catalog) })
      .catch((error: unknown) => { if (mounted) setSimulationError(errorMessage(error)) })
      .finally(() => { if (mounted) setSimulationLoading(false) })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    let mounted = true
    getAdminMasterCatalog()
      .then((catalog) => { if (mounted) setMasterCatalog(catalog) })
      .catch((error: unknown) => { if (mounted) setMasterError(errorMessage(error)) })
      .finally(() => { if (mounted) setMasterLoading(false) })
    return () => { mounted = false }
  }, [])
  const area = areas.find((item) => item.id === areaId) ?? areas[0]
  const catalogLoading = area.id === 'tax' ? taxLoading : area.id === 'indicators' ? financialLoading : area.id === 'simulator' ? simulationLoading : masterLoading
  const catalogError = area.id === 'tax' ? taxError : area.id === 'indicators' ? financialError : area.id === 'simulator' ? simulationError : masterError
  const retryCatalog = area.id === 'tax' ? reloadNormativeCatalog : area.id === 'indicators' ? reloadFinancialCatalog : area.id === 'simulator' ? reloadSimulationCatalog : reloadMasterCatalog
  const data = useMemo<AdminData>(() => ({
    ...seedData,
    industryClusters: areaId === 'indicators'
      ? (financialCatalog?.clusters ?? []) as AdminData['industryClusters']
      : (masterCatalog?.clusters ?? []) as AdminData['industryClusters'],
    economicActivities: (masterCatalog?.activities ?? []) as AdminData['economicActivities'],
    corporateStructures: (masterCatalog?.structures ?? []) as AdminData['corporateStructures'],
    taxpayerTypes: (masterCatalog?.taxpayer_types ?? []) as AdminData['taxpayerTypes'],
    professionalSpecialties: (masterCatalog?.specialties ?? []) as AdminData['professionalSpecialties'],
    norms: (normativeCatalog?.norms ?? []) as AdminData['norms'],
    obligations: (normativeCatalog?.obligations ?? []) as AdminData['obligations'],
    obligationRules: (normativeCatalog?.rules ?? []) as AdminData['obligationRules'],
    normativeParams: (normativeCatalog?.parameters ?? []) as AdminData['normativeParams'],
    financialConcepts: (financialCatalog?.concepts ?? []) as AdminData['financialConcepts'],
    clusterConcepts: (financialCatalog?.cluster_concepts ?? []) as AdminData['clusterConcepts'],
    derivedMagnitudes: (financialCatalog?.magnitudes ?? []) as AdminData['derivedMagnitudes'],
    indicators: (financialCatalog?.indicators ?? []) as AdminData['indicators'],
    clusterIndicators: (financialCatalog?.cluster_indicators ?? []) as AdminData['clusterIndicators'],
    benchmarks: (financialCatalog?.benchmarks ?? []) as AdminData['benchmarks'],
    scenarios: (simulationCatalog?.scenarios ?? []).map((scenario) => ({
      ...scenario,
      results: scenario.resultados,
    })) as AdminData['scenarios'],
    audits: [
      ...((normativeCatalog?.audits ?? []) as AdminData['audits']),
      ...((financialCatalog?.audits ?? []) as AdminData['audits']),
      ...((simulationCatalog?.audits ?? []) as AdminData['audits']),
      ...((masterCatalog?.audits ?? []) as AdminData['audits']),
      ...seedData.audits.filter((audit) =>
        !databaseCatalogTables.has(audit.tabla_afectada),
      ),
    ],
  }), [areaId, financialCatalog, masterCatalog, normativeCatalog, seedData, simulationCatalog])
  const schema = schemaById(entityByArea[area.id])
  const relationshipData = useMemo<AdminData>(() => ({
    ...data,
    industryClusters: ((masterCatalog?.clusters.length ? masterCatalog.clusters : financialCatalog?.clusters) ?? []) as AdminData['industryClusters'],
    economicActivities: (companyCatalog?.actividades_economicas ?? []).map((item) => ({
      id: item.id,
      codigo_ciiu: item.codigo,
      nombre: item.nombre,
      sector: item.sector,
      categoria: item.categoria,
      activo: true,
    })) as AdminData['economicActivities'],
    corporateStructures: (companyCatalog?.estructuras_societarias ?? []).map((item) => ({
      id: item.id,
      codigo: item.codigo,
      nombre: item.nombre,
      tipo_persona: item.tipo_persona,
      activo: true,
    })) as AdminData['corporateStructures'],
    taxpayerTypes: (companyCatalog?.tipos_contribuyente ?? []).map((item) => ({
      id: item.id,
      codigo: item.codigo,
      nombre: item.nombre,
      tipo_persona: item.tipo_persona,
      regimen_tributario: item.regimen_tributario,
      activo: true,
    })) as AdminData['taxpayerTypes'],
  }), [companyCatalog, data, financialCatalog, masterCatalog])
  const dialogData = schema.id === 'obligationRules' ? relationshipData : data
  const ruleReferenceCatalogLoading = schema.id === 'obligationRules'
    && (companyCatalogLoading || financialLoading)
  const ruleReferenceCatalogError = schema.id === 'obligationRules'
    ? companyCatalogError || financialError
    : ''
  const rows = useMemo(() => {
    const query = normalizeText(deferredSearch)
    const source = getParameterRows(data, schema.id)
    return query ? source.filter((row) => schema.searchKeys.some((key) => normalizeText(row[key]).includes(query))) : source
  }, [data, deferredSearch, schema])
  const columns: AdminTableColumn<EntityRecord>[] = nombrePrimero(schema.columns).map((column) => ({
    id: column.key,
    header: column.label,
    cell: (row) => displayCell(row, column, dialogData),
    sortValue: column.key === 'nombre' || column.key === 'codigo' || column.type === 'date'
      ? (row) => (row[column.key] == null ? null : String(row[column.key]))
      : undefined,
  }))
  const relevantTables = useMemo(
    () =>
      new Set(
        schemas.map((item) => {
          const key = getCollectionKey(item.id) ?? 'scenarios'
          return tableByEntity[item.id] ?? COLLECTION_TABLE_NAME[key] ?? key
        }),
      ),
    [],
  )
  const auditRows = useMemo(() => data.audits.filter((audit) => {
    if (!relevantTables.has(audit.tabla_afectada as never)) return false
    const matchesSearch = !deferredAuditSearch || normalizeText(`${audit.tabla_afectada} ${audit.accion} ${audit.registro_id}`).includes(normalizeText(deferredAuditSearch))
    return matchesSearch && (auditAction === 'Todos' || audit.accion === auditAction) && (auditTable === 'Todos' || audit.tabla_afectada === auditTable)
  }), [auditAction, auditTable, data.audits, deferredAuditSearch, relevantTables])
  const entityLabelFor = (tabla: string) => schemas.find((item) => {
    const key = getCollectionKey(item.id)
    return (tableByEntity[item.id] ?? (key ? COLLECTION_TABLE_NAME[key] ?? key : undefined)) === tabla
  })?.singular ?? tabla.replace(/_/g, ' ')
  const recordName = (record: Record<string, unknown> | null) => { if (!record) return undefined; for (const key of ['nombre', 'codigo', 'titulo']) { const value = record[key]; if (typeof value === 'string' && value) return value } return undefined }
  const describeAudit = (audit: AuditRecord) => {
    const label = entityLabelFor(audit.tabla_afectada)
    const name = recordName(audit.valores_nuevos) ?? recordName(audit.valores_anteriores) ?? audit.registro_id
    if (audit.accion === 'CREATE' || audit.accion === 'INSERT') return `Se agregó nuevo registro de ${label}: ${name}.`
    if (audit.accion === 'DELETE') return `Se eliminó ${label}: ${name}.`
    if (audit.valores_nuevos && audit.valores_anteriores) {
      const changedKey = Object.keys(audit.valores_nuevos).find((key) =>
        !['id', 'created_at', 'updated_at', 'created_by', 'updated_by'].includes(key)
        && displayValue(audit.valores_nuevos?.[key]) !== displayValue(audit.valores_anteriores?.[key]),
      )
      if (changedKey) return `Se actualizó ${changedKey.replace(/_/g, ' ')} de ${label} (${name}) de ${displayValue(audit.valores_anteriores[changedKey])} a ${displayValue(audit.valores_nuevos[changedKey])}.`
    }
    return `Se actualizó ${label}: ${name}.`
  }
  const auditActor = (audit: AuditRecord) => audit.usuario_correo
    || (audit.usuario_id ? `Usuario ${audit.usuario_id}` : 'Sistema o cuenta eliminada')
  const auditColumns: AdminTableColumn<AuditRecord>[] = [
    { id: 'date', header: 'Fecha', sortValue: (row) => row.created_at, cell: (row) => formatDate(row.created_at, true) },
    { id: 'user', header: 'Usuario', cell: (row) => <div><strong>{auditActor(row)}</strong>{row.usuario_id && !row.usuario_correo ? <small>{row.usuario_id}</small> : null}</div> },
    { id: 'action', header: 'Cambio realizado', cell: (row) => <AdminStatusBadge status={row.accion} /> },
    { id: 'table', header: 'Entidad', cell: (row) => etiqueta(entityLabelFor(row.tabla_afectada)) },
    { id: 'detail', header: 'Detalle', cell: (row) => describeAudit(row) },
  ]
  const selectEntity = (next: ParameterEntityId) => { setEntityByArea((current) => ({ ...current, [area.id]: next })); setSearch('') }
  const selectEntityByTitle = (title: string) => { const target = area.entities.map(schemaById).find((item) => item.title === title); if (target) selectEntity(target.id) }
  const isVersionedEntity = schema.id === 'obligationRules' || schema.id === 'normativeParams'
  const defaultValues = useMemo(() => isVersionedEntity
    ? { vigente_desde: nextDatabaseVersionDate(normativeCatalog, schema.id) }
    : {}, [isVersionedEntity, normativeCatalog, schema.id])
  const openRecord = (record: EntityRecord) => {
    if (schema.id === 'obligationRules' && record.estado_publicacion === 'EN_REVISION') return
    const nextVersion = nextDatabaseVersionDate(normativeCatalog, schema.id, record)
    const publishedRule = schema.id === 'obligationRules' && record.estado_publicacion === 'PUBLICADA'
    setEditing(publishedRule || (schema.id !== 'obligationRules' && isVersionedEntity)
      ? { ...record, vigente_desde: nextVersion }
      : record)
  }
  const ensureAdminStepUp = async (totpCode?: string) => {
    const authorization = await getAdminAuthorization()
    const validUntil = authorization.step_up_valid_until
      ? Date.parse(authorization.step_up_valid_until)
      : Number.NaN
    if (Number.isFinite(validUntil) && validUntil > Date.now()) return
    if (!totpCode) throw new Error('Ingresa un código de autenticación vigente para continuar.')
    await stepUpAdminAuthorization(totpCode)
  }
  const save = async (record: EntityRecord, totpCode?: string) => {
    if (area.id === 'tax') {
      const collection = taxCollectionByEntity[schema.id]
      if (!collection) throw new Error('Esta entidad no admite escrituras desde el catálogo tributario.')
      await ensureAdminStepUp(totpCode)
      const payload = schema.id === 'obligationRules'
        ? { ...record, formula_fecha_validada: false, formula_monto_validada: false }
        : record
      if (editing) await updateAdminNormativeRecord(collection, editing.id, payload)
      else await createAdminNormativeRecord(collection, payload)
      await reloadNormativeCatalog()
      setEditing(undefined)
      return
    }
    if (area.id === 'indicators') {
      const collection = financialCollectionByEntity[schema.id]
      if (!collection) throw new Error('Esta entidad no admite escrituras desde el catálogo financiero.')
      await ensureAdminStepUp(totpCode)
      const payload = Object.fromEntries(schema.fields.map((field) => [field.key, record[field.key]]))
      if (schema.id === 'indicators') {
        payload.mejor_si_mayor = record.mejor_si_mayor === 'MAYOR'
          ? true
          : record.mejor_si_mayor === 'MENOR' ? false : null
      }
      if (editing) await updateAdminFinancialRecord(collection, editing.id, payload)
      else await createAdminFinancialRecord(collection, payload)
      await reloadFinancialCatalog()
      setEditing(undefined)
      return
    }
    if (area.id === 'simulator') {
      const collectionByEntity: Partial<Record<ParameterEntityId, AdminSimulationCollection>> = {
        scenarios: 'scenarios',
        scenarioVariables: 'variables',
        scenarioResults: 'results',
      }
      const collection = collectionByEntity[schema.id]
      if (!collection) throw new Error('Esta entidad no admite escrituras desde el catálogo de simulación.')
      await ensureAdminStepUp(totpCode)
      const payload = Object.fromEntries(schema.fields.map((field) => [field.key, record[field.key]]))
      if (editing) await updateAdminSimulationRecord(collection, editing.id, payload)
      else await createAdminSimulationRecord(collection, payload)
      await reloadSimulationCatalog()
      setEditing(undefined)
      return
    }
    const masterCollection = masterCollectionByEntity[schema.id]
    if (!masterCollection) throw new Error('Esta vista es informativa y no admite cambios persistentes.')
    await ensureAdminStepUp(totpCode)
    const payload = Object.fromEntries(schema.fields.map((field) => [field.key, record[field.key]]))
    if (editing) await updateAdminMasterCatalogRecord(masterCollection, editing.id, {
      ...payload, expected_updated_at: editing.updated_at,
    })
    else await createAdminMasterCatalogRecord(masterCollection, payload)
    await Promise.all([reloadMasterCatalog(), reloadCompanyCatalog(), reloadFinancialCatalog()])
    setEditing(undefined)
  }
  const submitRuleWorkflow = async (payload: {
    decision?: 'APROBAR' | 'DEVOLVER'
    formula_fecha_validada?: boolean
    formula_monto_validada?: boolean
    motivo: string
    totpCode?: string
  }) => {
    if (!ruleWorkflow) return
    await ensureAdminStepUp(payload.totpCode)
    if (ruleWorkflow.action === 'request') {
      await submitAdminNormativeRuleReview(ruleWorkflow.row.id, { motivo: payload.motivo })
    } else if (ruleWorkflow.action === 'review' && payload.decision) {
      await reviewAdminNormativeRule(ruleWorkflow.row.id, {
        decision: payload.decision,
        formula_fecha_validada: payload.formula_fecha_validada ?? false,
        formula_monto_validada: payload.formula_monto_validada ?? false,
        motivo: payload.motivo,
      })
    } else if (ruleWorkflow.action === 'publish') {
      await publishAdminNormativeRule(ruleWorkflow.row.id, { motivo: payload.motivo })
    }
    setRuleWorkflow(null)
    await reloadNormativeCatalog()
  }
  const exportRows = rows.map((row) => schema.columns.map((column) => column.type === 'relation'
    ? relationLabel(data, column.relationTo, row[column.key], column.labelKey)
    : column.key === 'tamano_empresa' || column.key === 'banda_tamano'
      ? formatCompanySize(row[column.key])
      : displayValue(row[column.key])))
  const dialogKey = `${schema.id}:${editing === undefined ? 'closed' : editing === null ? 'new' : editing.id}`
  return (
    <>
      <AdminPageHeader title="Parámetros normativos" description="Centraliza la configuración tributaria, financiera y de simulación que utiliza SAFE." />
      <AdminCard className="mt-5">
        <AdminTabs
          ariaLabel="Áreas de parámetros"
          value={areaId}
          onChange={(value) => { setAreaId(value); setSearch('') }}
          items={areas.map((item) => ({ value: item.id, label: item.label }))}
        >
          <div className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-[15px] font-semibold text-ink-900">{area.label}</h2><p className="mt-0.5 text-[13px] text-ink-700">{area.description}</p></div>
              <AdminButton variant="primary" onClick={() => setEditing(null)} disabled={catalogLoading || Boolean(catalogError) || ruleReferenceCatalogLoading || Boolean(ruleReferenceCatalogError)}>
                <Plus aria-hidden="true" size={15} />Nuevo
              </AdminButton>
            </div>
            {area.id === 'indicators' ? <HealthMethodologyPanel ensureStepUp={ensureAdminStepUp} /> : null}
            {area.id === 'tax' && normativeCatalog?.formulas_require_expert_review ? (
              <p role="note" className="mt-3 rounded-lg border border-amber-brand/40 bg-amber-soft p-3 text-[13px] text-ink-900">Las fórmulas requieren revisión experta antes de producción. No se ejecutan ni se marcan como aprobadas desde este formulario.</p>
            ) : null}
            {catalogLoading ? <p role="status" className="mt-3">Cargando cat&#225;logo&#8230;</p> : null}
            {catalogError ? (
              <div className="mt-3" role="alert">
                <p>{catalogError}</p>
                <AdminButton size="sm" onClick={() => void retryCatalog()}>
                  {area.id === 'indicators' ? 'Reintentar catálogo financiero' : area.id === 'simulator' ? 'Reintentar catálogo de simulación' : 'Reintentar'}
                </AdminButton>
              </div>
            ) : null}
            {ruleReferenceCatalogLoading ? <p role="status" className="mt-3">Cargando catálogos de referencia…</p> : null}
            {ruleReferenceCatalogError ? (
              <div className="mt-3" role="alert">
                <p>{ruleReferenceCatalogError}</p>
                <AdminButton size="sm" onClick={() => void Promise.all([reloadCompanyCatalog(), reloadFinancialCatalog()])}>
                  Reintentar catálogos de referencia
                </AdminButton>
              </div>
            ) : null}
            <AdminFilterBar
              search={search}
              onSearch={setSearch}
              searchPlaceholder={`Buscar en ${schema.title.toLocaleLowerCase('es')}`}
              actions={(
                <>
                  <AdminButton size="sm" variant="ghost" onClick={() => setSearch('')}><RefreshCcw aria-hidden="true" size={15} />Limpiar</AdminButton>
                  <AdminButton size="sm" onClick={() => downloadExcel(schema.title, schema.columns.map((column) => column.label), exportRows, `safe-${schema.id}`)}><Download aria-hidden="true" size={15} />Exportar Excel</AdminButton>
                </>
              )}
            >
              <AdminSelectFilter label="Categoría" value={schema.title} options={area.entities.map((id) => schemaById(id).title)} onChange={selectEntityByTitle} />
            </AdminFilterBar>
            <AdminDataTable
              rows={rows}
              columns={columns}
              rowKey={(row) => row.id}
              emptyTitle={area.id === 'tax' ? 'No hay datos tributarios disponibles.' : area.id === 'indicators' ? 'No hay datos financieros disponibles.' : area.id === 'simulator' ? 'No hay escenarios configurados.' : 'Sin resultados'}
              emptyDescription={area.id === 'tax' || area.id === 'indicators' || area.id === 'simulator' ? 'El catálogo de la base de datos no devolvió registros.' : undefined}
              caption={`${schema.title}: parámetros administrados`}
              filtered={Boolean(search.trim())}
              pageSize={7}
              itemLabel="registros configurados"
              renderActions={(row) => (
                <div className="admin-table-actions__group">
                  {!(schema.id === 'obligationRules' && row.estado_publicacion === 'EN_REVISION') ? (
                    <AdminButton size="icon" variant="ghost" onClick={() => openRecord(row)} aria-label={schema.id === 'obligationRules' && row.estado_publicacion !== 'PUBLICADA' ? `Editar borrador de ${schema.singular}` : isVersionedEntity ? `Nueva versión de ${schema.singular}` : `Editar ${schema.singular}`}>
                      <Edit3 aria-hidden="true" size={16} />
                    </AdminButton>
                  ) : null}
                  {schema.id === 'obligationRules' && row.estado_publicacion === 'BORRADOR' ? (
                    <AdminButton size="sm" variant="secondary" onClick={() => setRuleWorkflow({ row, action: 'request' })}>Enviar regla a revisión</AdminButton>
                  ) : null}
                  {schema.id === 'obligationRules' && row.estado_publicacion === 'EN_REVISION' ? (
                    <AdminButton size="sm" variant={row.revision_aprobada === true ? 'primary' : 'secondary'} onClick={() => setRuleWorkflow({ row, action: row.revision_aprobada === true ? 'publish' : 'review' })}>
                      {row.revision_aprobada === true ? 'Publicar' : 'Revisar'}
                    </AdminButton>
                  ) : null}
                </div>
              )}
              actionsLabel="Acciones"
            />
          </div>
        </AdminTabs>
      </AdminCard>
      <section className="mt-6">
        <div><h2 className="text-[16px] font-semibold text-ink-900">Historial de modificaciones</h2><p className="mt-0.5 text-[13px] text-ink-700">Quién cambió qué en los parámetros y catálogos, y cuándo.</p></div>
        <AdminCard className="mt-3">
          <AdminFilterBar search={auditSearch} onSearch={setAuditSearch} searchPlaceholder="Buscar cambio o registro">
            <AdminSelectFilter label="Acción" value={auditAction} options={['Todos', ...uniqueValues(data.audits, 'accion')]} onChange={setAuditAction} />
            <AdminSelectFilter label="Entidad" value={auditTable} options={['Todos', ...uniqueValues(data.audits.filter((audit) => relevantTables.has(audit.tabla_afectada as never)), 'tabla_afectada')]} onChange={setAuditTable} />
          </AdminFilterBar>
          <AdminDataTable rows={auditRows} columns={auditColumns} rowKey={(row) => row.id} caption="Historial de modificaciones de parámetros" pageSize={6} itemLabel="cambios registrados" filtered={Boolean(auditSearch.trim()) || auditAction !== 'Todos' || auditTable !== 'Todos'} emptyTitle={auditSearch.trim() || auditAction !== 'Todos' || auditTable !== 'Todos' ? undefined : 'Aún no hay cambios registrados'} emptyDescription={auditSearch.trim() || auditAction !== 'Todos' || auditTable !== 'Todos' ? undefined : 'Cada vez que se cree o edite un parámetro, el cambio aparecerá aquí.'} />
        </AdminCard>
      </section>
      <AdminParameterFormDialog
        key={dialogKey}
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        schema={schema}
        record={editing ?? null}
        data={dialogData}
        requiresStepUp={area.id === 'tax' || area.id === 'indicators' || area.id === 'simulator' || area.id === 'catalogs'}
        defaultValues={defaultValues}
        titleOverride={schema.id === 'obligationRules' && editing && editing.estado_publicacion !== 'PUBLICADA'
          ? `Editar borrador de ${schema.singular}`
          : isVersionedEntity && editing ? `Nueva versión de ${schema.singular}` : undefined}
        onSave={save}
      />
      {ruleWorkflow ? (
        <AdminRuleWorkflowDialog
          rule={ruleWorkflow.row as never}
          action={ruleWorkflow.action}
          onClose={() => setRuleWorkflow(null)}
          onSubmit={submitRuleWorkflow}
        />
      ) : null}
    </>
  )
}
