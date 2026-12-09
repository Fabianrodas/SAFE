import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, Download, Eye, RefreshCcw, ShieldAlert } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiRequestError, getAdminOperationsAudit, type AdminOperationsAuditFilters, type AdminOperationsAuditPage, type AdminOperationsAuditTab, type AdminOperationalAudit, type AdminOperationalIncident, type AdminOperationalLog } from '@/api/public'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { displayValue, formatDate, titleCase } from '@/portal/admin/lib/format'
import { conModulosLegibles, etiqueta, modulo } from '@/portal/admin/lib/etiquetas'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminKpiCard } from '@/portal/admin/components/ui/AdminKpiCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { AdminTabs } from '@/portal/admin/components/ui/AdminTabs'
import { AdminAuditChangeDrawer } from './AdminAuditChangeDrawer'
import { AdminIncidentDrawer } from './AdminIncidentDrawer'

type AuditTab = AdminOperationsAuditTab
// Tope de páginas al exportar: evita un ciclo si el servidor devolviera siempre un cursor.
const MAX_EXPORT_PAGES = 1000
// Mismo límite que valida la API (`q` hasta 200 caracteres).
const MAX_SEARCH_LENGTH = 200
const EMPTY_PAGE: AdminOperationsAuditPage = {
  incidents: [],
  logs: [],
  audits: [],
  has_more: { incidents: false, logs: false, audits: false },
  totals: { incidents: 0, logs: 0, audits: 0, incident_states: { ABIERTA: 0, REVISADA: 0, RESUELTA: 0 } },
  total: null,
  next_cursor: null,
  filter_options: {
    incidents: { status: [], secondary: [] },
    logs: { status: [], secondary: [] },
    audits: { status: [], secondary: [] },
  },
}

function summarizeCambio(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string {
  if (!after) {
    const keys = before ? Object.keys(before) : []
    return keys.length ? `Eliminado: ${keys.slice(0, 2).map(titleCase).join(', ')}` : 'Registro eliminado'
  }
  const keys = Object.keys(after)
  if (!keys.length) return 'Sin cambios de valor'
  return keys
    .slice(0, 2)
    .map((key) => `${titleCase(key)}: ${before ? displayValue(before[key]) : '—'} → ${displayValue(after[key])}`)
    .join(' · ')
}

function appendUnique<T extends { id: string }>(current: T[], next: T[]): T[] {
  const rows = new Map(current.map((row) => [row.id, row]))
  for (const row of next) rows.set(row.id, row)
  return [...rows.values()]
}

function combinePages(current: AdminOperationsAuditPage, next: AdminOperationsAuditPage): AdminOperationsAuditPage {
  return {
    incidents: appendUnique(current.incidents, next.incidents),
    logs: appendUnique(current.logs, next.logs),
    audits: appendUnique(current.audits, next.audits),
    has_more: next.has_more,
    totals: next.totals,
    total: next.total,
    filter_options: next.filter_options,
    next_cursor: next.next_cursor,
  }
}

function getLoadError(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : 'No se pudo cargar el historial operativo.'
}

export function AdminAuditScreen() {
  const [data, setData] = useState<AdminOperationsAuditPage | null>(null)
  const [manualLoading, setManualLoading] = useState(false)
  const [settledKey, setSettledKey] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const requestVersion = useRef(0)
  const retryRequest = useRef<{ cursor: string | null; append: boolean; tab: AuditTab; filters: AdminOperationsAuditFilters }>({
    cursor: null, append: false, tab: 'incidents', filters: {},
  })
  const [selectedTab, setTab] = useState<AuditTab>('incidents')
  // Enlace profundo desde un aviso (`?incidencia=CÓDIGO`): se busca por código y se abre al cargar.
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedIncident = searchParams.get('incidencia')
  const tab = linkedIncident ? 'incidents' : selectedTab
  const [search, setSearch] = useState(() => linkedIncident ?? '')
  const deferred = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [secondary, setSecondary] = useState('Todos')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [selectedFromTable, setSelected] = useState<AdminOperationalIncident | null>(null)
  const selected = selectedFromTable ?? data?.incidents.find((incident) => incident.codigo === linkedIncident) ?? null
  const [selectedAudit, setSelectedAudit] = useState<AdminOperationalAudit | null>(null)

  const dateError = from && to && from > to ? 'La fecha inicial no puede ser posterior a la final.' : null
  const filters = useMemo<AdminOperationsAuditFilters>(() => ({
    q: (linkedIncident ?? deferred).trim().slice(0, MAX_SEARCH_LENGTH) || undefined,
    status: status === 'Todos' ? undefined : status,
    secondary: secondary === 'Todos' ? undefined : secondary,
    date_from: from || undefined,
    date_to: to || undefined,
  }), [deferred, from, linkedIncident, secondary, status, to])

  const queryKey = JSON.stringify([tab, filters])
  const loading = manualLoading || (!dateError && settledKey !== queryKey)
  const error = failure?.key === queryKey ? failure.message : null

  const fetchAudit = useCallback((
    requestedCursor: string | null,
    append: boolean,
    requestedTab: AuditTab,
    requestedFilters: AdminOperationsAuditFilters,
  ) => {
    const currentVersion = ++requestVersion.current
    const key = JSON.stringify([requestedTab, requestedFilters])
    retryRequest.current = { cursor: requestedCursor, append, tab: requestedTab, filters: requestedFilters }
    return getAdminOperationsAudit(0, requestedTab, requestedFilters, requestedCursor)
      .then((response) => {
        if (currentVersion !== requestVersion.current) return
        setFailure(null)
        setData((current) => append && current ? combinePages(current, response) : response)
      })
      .catch((cause: unknown) => {
        if (currentVersion !== requestVersion.current) return
        if (!append) setData(null)
        setFailure({
          key,
          message: append
            ? `No se pudieron cargar los registros anteriores. ${getLoadError(cause)} Los registros ya cargados siguen visibles.`
            : getLoadError(cause),
        })
      })
      .finally(() => {
        if (currentVersion !== requestVersion.current) return
        setManualLoading(false)
        setSettledKey(key)
      })
  }, [])

  useEffect(() => {
    if (!dateError) void fetchAudit(null, false, tab, filters)
  }, [dateError, fetchAudit, filters, tab])

  const load = (cursor: string | null, append: boolean, auditTab: AuditTab, auditFilters: AdminOperationsAuditFilters) => {
    setManualLoading(true)
    setFailure(null)
    return fetchAudit(cursor, append, auditTab, auditFilters)
  }

  const clearIncidentLink = () => {
    if (!linkedIncident) return
    const next = new URLSearchParams(searchParams)
    next.delete('incidencia')
    setSearchParams(next, { replace: true })
  }

  const closeIncident = () => {
    setSelected(null)
    if (linkedIncident) {
      setSearch(linkedIncident)
      setTab('incidents')
      clearIncidentLink()
    }
  }

  const operations = data ?? EMPTY_PAGE
  const reset = () => { setSearch(''); setStatus('Todos'); setSecondary('Todos'); setFrom(''); setTo('') }
  const changeTab = (value: AuditTab) => { clearIncidentLink(); setTab(value); reset(); setSelected(null); setSelectedAudit(null) }
  const incidentColumns: AdminTableColumn<AdminOperationalIncident>[] = [
    { id: 'title', header: 'Incidencia', sortValue: (row) => row.titulo, cell: (row) => <div><strong>{conModulosLegibles(row.titulo)}</strong><small>{row.codigo_error ? `${etiqueta(row.codigo_error)} · ${row.codigo}` : row.codigo}</small></div> },
    { id: 'module', header: 'Módulo', cell: (row) => modulo(row.modulo) },
    { id: 'status', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'date', header: 'Fecha', sortValue: (row) => row.created_at, cell: (row) => formatDate(row.created_at, true) },
  ]
  const logColumns: AdminTableColumn<AdminOperationalLog>[] = [
    { id: 'date', header: 'Fecha', sortValue: (row) => row.created_at, cell: (row) => formatDate(row.created_at, true) },
    { id: 'user', header: 'Usuario / IP', cell: (row) => <div><strong>{row.correo_usuario}</strong><small>{row.direccion_ip}</small></div> },
    { id: 'action', header: 'Acción', cell: (row) => etiqueta(row.accion) },
    { id: 'module', header: 'Módulo', cell: (row) => modulo(row.modulo) },
  ]
  const auditColumns: AdminTableColumn<AdminOperationalAudit>[] = [
    { id: 'date', header: 'Fecha', sortValue: (row) => row.created_at, cell: (row) => formatDate(row.created_at, true) },
    { id: 'user', header: 'Actor', cell: (row) => row.usuario_id ?? 'Sistema o cuenta eliminada' },
    { id: 'action', header: 'Acción', cell: (row) => <AdminStatusBadge status={row.accion} /> },
    { id: 'entity', header: 'Entidad / ID', cell: (row) => <div><strong>{titleCase(row.tabla_afectada)}</strong><small>{row.registro_id}</small></div> },
    { id: 'change', header: 'Cambio', cell: (row) => summarizeCambio(row.valores_anteriores, row.valores_nuevos) },
  ]
  const statusOptions = ['Todos', ...operations.filter_options[tab].status]
  const secondOptions = ['Todos', ...operations.filter_options[tab].secondary]
  const hasMore = operations.has_more[tab]
  const total = operations.total ?? operations.totals[tab]
  const filtered = Boolean(deferred.trim()) || status !== 'Todos' || secondary !== 'Todos' || Boolean(from) || Boolean(to)
  const exportHeaders = tab === 'incidents'
    ? ['Código', 'Módulo', 'Título', 'Estado', 'Fecha']
    : tab === 'logs'
      ? ['Fecha', 'Correo', 'IP', 'Acción', 'Módulo']
      : ['Fecha', 'Entidad', 'Registro', 'Acción', 'Resumen', 'Valores anteriores', 'Valores nuevos']

  const exportCurrentTab = async () => {
    if (exporting || !data) return
    setExporting(true)
    setFailure(null)
    try {
      // Recorre desde el inicio con el cursor del servidor: cada página empieza después de la
      // última fila vista, así que no se saltan ni repiten filas aunque la lista cambie.
      let rows: Array<AdminOperationalIncident | AdminOperationalLog | AdminOperationalAudit> = []
      let cursor: string | null = null
      let expected = total
      for (let page = 0; page < MAX_EXPORT_PAGES; page += 1) {
        const response = await getAdminOperationsAudit(0, tab, filters, cursor)
        rows = appendUnique(rows, response[tab] as typeof rows)
        expected = response.total ?? expected
        cursor = response.next_cursor
        if (!cursor) break
      }
      if (cursor || rows.length !== expected) throw new Error('La lista cambió mientras se preparaba la exportación. Actualiza y vuelve a intentarlo.')
      const exportRows = tab === 'incidents'
        ? (rows as AdminOperationalIncident[]).map((row) => [row.codigo, row.modulo, row.titulo, row.estado, row.created_at])
        : tab === 'logs'
          ? (rows as AdminOperationalLog[]).map((row) => [row.created_at, row.correo_usuario, row.direccion_ip, row.accion, row.modulo])
          : (rows as AdminOperationalAudit[]).map((row) => [
            row.created_at,
            row.tabla_afectada,
            row.registro_id,
            row.accion,
            summarizeCambio(row.valores_anteriores, row.valores_nuevos),
            JSON.stringify(row.valores_anteriores ?? {}),
            JSON.stringify(row.valores_nuevos ?? {}),
          ])
      downloadExcel('Auditoría', exportHeaders, exportRows, `safe-${tab}`)
    } catch (cause) {
      setFailure({ key: queryKey, message: getLoadError(cause) })
    } finally {
      setExporting(false)
    }
  }

  return <>
    <AdminPageHeader title="Incidencias y auditoría" description="Consulta incidencias operativas, eventos registrados y cambios administrativos." actions={<Link className="admin-button admin-button--secondary admin-button--md" to="/app/admin/alertas-seguridad"><ShieldAlert aria-hidden="true" size={16} />Alertas de seguridad</Link>} />
    <div className="admin-kpi-grid mt-5">
      <AdminKpiCard item={{ title: 'Incidencias abiertas', value: data ? data.totals.incident_states.ABIERTA : '—', note: 'Esperan revisión de un administrador', icon: AlertTriangle, ayuda: 'Errores de la plataforma que nadie ha revisado todavía. Ábrelos para ver el detalle y marcarlos como resueltos.' }} />
      <AdminKpiCard item={{ title: 'En revisión', value: data ? data.totals.incident_states.REVISADA : '—', note: 'Alguien ya las está atendiendo', icon: Clock3, ayuda: 'Incidencias revisadas que aún no se cierran.' }} />
      <AdminKpiCard item={{ title: 'Resueltas', value: data ? data.totals.incident_states.RESUELTA : '—', note: 'Total registrado, sin depender de la página cargada', icon: CheckCircle2, ayuda: 'Incidencias cerradas en todo el historial, incluidas las páginas anteriores.' }} />
    </div>
    <AdminCard className="mt-5">
      {error && <div className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-danger-soft p-3 text-[13px] text-ink-900" role="alert"><span>{error}</span><AdminButton size="sm" onClick={() => { const retry = retryRequest.current; void load(retry.cursor, retry.append, retry.tab, retry.filters) }} disabled={loading}>Reintentar</AdminButton></div>}
      <AdminTabs ariaLabel="Incidencias y auditoría" value={tab} onChange={changeTab} items={[
        { value: 'incidents', label: 'Incidencias', count: data?.totals.incidents },
        { value: 'logs', label: 'Actividad reciente', count: data?.totals.logs },
        { value: 'audits', label: 'Auditoría', count: data?.totals.audits },
      ]}>
        <AdminFilterBar search={search} onSearch={setSearch} searchMaxLength={MAX_SEARCH_LENGTH} actions={<>
          <AdminButton size="sm" variant="ghost" onClick={reset}><RefreshCcw aria-hidden="true" size={15} />Limpiar filtros</AdminButton>
          <AdminButton size="sm" onClick={() => { void load(null, false, tab, filters) }} disabled={loading}><RefreshCcw aria-hidden="true" size={15} />Actualizar</AdminButton>
          <AdminButton size="sm" onClick={() => { void exportCurrentTab() }} disabled={loading || exporting || total === 0} title="Exportar todos los resultados de los filtros actuales"><Download aria-hidden="true" size={15} />{exporting ? 'Preparando…' : 'Exportar Excel'}</AdminButton>
        </>}>
          <AdminSelectFilter label={tab === 'incidents' ? 'Estado' : 'Acción'} value={status} options={statusOptions} onChange={setStatus} />
          <label className="admin-select-control"><span>{tab === 'audits' ? 'Entidad' : 'Módulo'}</span><select value={secondary} onChange={(event) => setSecondary(event.target.value)}>{secondOptions.map((option) => <option key={option} value={option}>{option === 'Todos' ? 'Todos' : tab === 'audits' ? titleCase(option) : modulo(option)}</option>)}</select></label>
          <label className="admin-select-control"><span>Desde</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="admin-select-control"><span>Hasta</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </AdminFilterBar>
        {dateError ? <p className="mx-4 mb-3 rounded-lg border border-destructive/30 bg-danger-soft p-3 text-[13px] text-ink-900" role="alert">{dateError}</p> : null}
        {loading && !data && !dateError ? <p className="p-5 text-center text-sm text-ink-500" role="status">Cargando historial operativo…</p> : null}
        {!loading && !data && !error && !dateError ? <div className="p-5 text-center text-sm text-ink-500">No hay historial disponible.</div> : null}
        {data && !dateError ? <>
        {tab === 'incidents' ? <AdminDataTable rows={operations.incidents} columns={incidentColumns} rowKey={(row) => row.id} caption="Incidencias administrativas" filtered={filtered} emptyTitle={filtered ? 'No encontramos coincidencias' : 'No hay incidencias registradas'} emptyDescription={filtered ? 'Prueba con otros filtros o amplía el periodo.' : 'Los errores operativos aparecerán aquí cuando se registren.'} pageSize={7} itemLabel="incidencias" actionsLabel="Acciones" renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setSelected(row)} aria-label={`Ver incidencia ${row.codigo}`} title="Ver detalle"><Eye aria-hidden="true" size={16} /></AdminButton>} /> : null}
        {tab === 'logs' ? <AdminDataTable rows={operations.logs} columns={logColumns} rowKey={(row) => row.id} caption="Actividad reciente" filtered={filtered} emptyTitle={filtered ? 'No encontramos coincidencias' : 'No hay eventos registrados'} emptyDescription={filtered ? 'Prueba con otros filtros o amplía el periodo.' : 'Los ingresos y acciones de los usuarios aparecerán aquí.'} pageSize={7} itemLabel="registros de actividad" /> : null}
        {tab === 'audits' ? <AdminDataTable rows={operations.audits} columns={auditColumns} rowKey={(row) => row.id} caption="Auditoría de cambios" filtered={filtered} emptyTitle={filtered ? 'No encontramos coincidencias' : 'No hay cambios registrados'} emptyDescription={filtered ? 'Prueba con otros filtros o amplía el periodo.' : 'La auditoría conserva los cambios persistidos y redacta valores sensibles.'} pageSize={7} itemLabel="cambios registrados" actionsLabel="Detalle" renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setSelectedAudit(row)} aria-label={`Ver cambio de ${titleCase(row.tabla_afectada)}`} title="Ver cambios"><Eye aria-hidden="true" size={16} /></AdminButton>} /> : null}
        <p className="px-4 pb-3 text-center text-xs text-ink-500">{total.toLocaleString('es-EC')} resultados para estos filtros.</p>
        {hasMore ? <div className="flex justify-center border-t border-line/70 p-3"><AdminButton size="sm" onClick={() => { void load(operations.next_cursor, true, tab, filters) }} disabled={loading}>{loading ? 'Cargando…' : 'Cargar registros anteriores'}</AdminButton></div> : null}
        </> : null}
        {loading && data ? <p className="p-3 text-center text-sm text-ink-500" role="status">Actualizando registros…</p> : null}
      </AdminTabs>
    </AdminCard>
    <AdminIncidentDrawer incident={selected} onClose={closeIncident} onResolved={() => { void load(null, false, tab, filters) }} />
    <AdminAuditChangeDrawer audit={selectedAudit} onClose={() => setSelectedAudit(null)} />
  </>
}
