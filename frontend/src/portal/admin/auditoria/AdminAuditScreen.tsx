import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, Download, Eye, RefreshCcw, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiRequestError, getAdminOperationsAudit, type AdminOperationalAudit, type AdminOperationalIncident, type AdminOperationalLog, type AdminOperationsAuditPage } from '@/api/public'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { matchesQuery, uniqueValues } from '@/portal/admin/lib/filtering'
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
import { AdminIncidentDrawer } from './AdminIncidentDrawer'

type AuditTab = 'incidents' | 'logs' | 'audits'
const PAGE_SIZE = 100
const EMPTY_PAGE: AdminOperationsAuditPage = {
  incidents: [],
  logs: [],
  audits: [],
  has_more: { incidents: false, logs: false, audits: false },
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

function combinePages(current: AdminOperationsAuditPage, next: AdminOperationsAuditPage): AdminOperationsAuditPage {
  return {
    incidents: [...current.incidents, ...next.incidents],
    logs: [...current.logs, ...next.logs],
    audits: [...current.audits, ...next.audits],
    has_more: next.has_more,
  }
}

function getLoadError(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : 'No se pudo cargar el historial operativo.'
}

export function AdminAuditScreen() {
  const [data, setData] = useState<AdminOperationsAuditPage | null>(null)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestVersion = useRef(0)
  const [tab, setTab] = useState<AuditTab>('incidents')
  const [search, setSearch] = useState('')
  const deferred = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [secondary, setSecondary] = useState('Todos')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [selected, setSelected] = useState<AdminOperationalIncident | null>(null)

  const load = useCallback(async (requestedOffset: number, append = false) => {
    const currentVersion = ++requestVersion.current
    setLoading(true)
    setError(null)
    try {
      const response = await getAdminOperationsAudit(requestedOffset)
      if (currentVersion !== requestVersion.current) return
      setData((current) => append && current ? combinePages(current, response) : response)
      setOffset(requestedOffset)
    } catch (cause) {
      if (currentVersion !== requestVersion.current) return
      if (!append) setData(null)
      setError(getLoadError(cause))
    } finally {
      if (currentVersion === requestVersion.current) setLoading(false)
    }
  }, [])

  useEffect(() => { void load(0) }, [load])

  const operations = data ?? EMPTY_PAGE
  const incidents = useMemo(
    () => operations.incidents.filter((row) =>
      matchesQuery(row, deferred, ['codigo', 'codigo_error', 'titulo', 'modulo'])
      && (status === 'Todos' || row.estado === status)
      && (secondary === 'Todos' || row.modulo === secondary)
      && (!from || row.created_at.slice(0, 10) >= from)
      && (!to || row.created_at.slice(0, 10) <= to)),
    [deferred, from, operations.incidents, secondary, status, to],
  )
  const logs = useMemo(
    () => operations.logs.filter((row) =>
      matchesQuery(row, deferred, ['correo_usuario', 'direccion_ip', 'accion', 'modulo'])
      && (status === 'Todos' || row.accion === status)
      && (secondary === 'Todos' || row.modulo === secondary)
      && (!from || row.created_at.slice(0, 10) >= from)
      && (!to || row.created_at.slice(0, 10) <= to)),
    [deferred, from, operations.logs, secondary, status, to],
  )
  const audits = useMemo(
    () => operations.audits.filter((row) =>
      matchesQuery(row, deferred, ['tabla_afectada', 'registro_id', 'accion'])
      && (status === 'Todos' || row.accion === status)
      && (secondary === 'Todos' || row.tabla_afectada === secondary)
      && (!from || row.created_at.slice(0, 10) >= from)
      && (!to || row.created_at.slice(0, 10) <= to)),
    [deferred, from, operations.audits, secondary, status, to],
  )
  const reset = () => { setSearch(''); setStatus('Todos'); setSecondary('Todos'); setFrom(''); setTo('') }
  const changeTab = (value: AuditTab) => { setTab(value); reset() }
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
  const statusOptions = tab === 'incidents'
    ? ['Todos', ...uniqueValues(operations.incidents, 'estado')]
    : tab === 'logs'
      ? ['Todos', ...uniqueValues(operations.logs, 'accion')]
      : ['Todos', ...uniqueValues(operations.audits, 'accion')]
  const secondOptions = tab === 'incidents'
    ? ['Todos', ...uniqueValues(operations.incidents, 'modulo')]
    : tab === 'logs'
      ? ['Todos', ...uniqueValues(operations.logs, 'modulo')]
      : ['Todos', ...uniqueValues(operations.audits, 'tabla_afectada')]
  const hasMore = operations.has_more[tab]
  const exportHeaders = tab === 'incidents'
    ? ['Código', 'Módulo', 'Título', 'Estado', 'Fecha']
    : tab === 'logs'
      ? ['Fecha', 'Correo', 'IP', 'Acción', 'Módulo']
      : ['Fecha', 'Entidad', 'Registro', 'Acción', 'Cambio']
  const exported = tab === 'incidents'
    ? incidents.map((row) => [row.codigo, row.modulo, row.titulo, row.estado, row.created_at])
    : tab === 'logs'
      ? logs.map((row) => [row.created_at, row.correo_usuario, row.direccion_ip, row.accion, row.modulo])
      : audits.map((row) => [row.created_at, row.tabla_afectada, row.registro_id, row.accion, summarizeCambio(row.valores_anteriores, row.valores_nuevos)])

  return <>
    <AdminPageHeader title="Incidencias y auditoría" description="Consulta incidencias operativas, eventos registrados y cambios administrativos." actions={<Link className="admin-button admin-button--secondary admin-button--md" to="/app/admin/alertas-seguridad"><ShieldAlert aria-hidden="true" size={16} />Alertas de seguridad</Link>} />
    <div className="admin-kpi-grid mt-5">
      <AdminKpiCard item={{ title: 'Incidencias abiertas', value: operations.incidents.filter((row) => row.estado === 'ABIERTA').length, note: 'Esperan revisión de un administrador', icon: AlertTriangle, ayuda: 'Errores de la plataforma que nadie ha revisado todavía. Ábrelos para ver el detalle y marcarlos como resueltos.' }} />
      <AdminKpiCard item={{ title: 'En revisión', value: operations.incidents.filter((row) => row.estado === 'REVISADA').length, note: 'Alguien ya las está atendiendo', icon: Clock3, ayuda: 'Incidencias revisadas que aún no se cierran.' }} />
      <AdminKpiCard item={{ title: 'Resueltas', value: operations.incidents.filter((row) => row.estado === 'RESUELTA').length, note: 'Cerradas entre los registros cargados', icon: CheckCircle2, ayuda: 'Incidencias cerradas. Se cuentan solo las de los registros cargados en esta pantalla.' }} />
    </div>
    <AdminCard className="mt-5">
      {error && <div className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-danger-soft p-3 text-[13px] text-ink-900" role="alert"><span>{error}</span><AdminButton size="sm" onClick={() => { void load(data ? offset : 0, Boolean(data)) }}>Reintentar</AdminButton></div>}
      {loading && !data ? <p className="p-5 text-center text-sm text-ink-500" role="status">Cargando historial operativo…</p> : null}
      {!loading && !data && !error ? <div className="p-5 text-center text-sm text-ink-500">No hay historial disponible.</div> : null}
      {data ? <AdminTabs ariaLabel="Incidencias y auditoría" value={tab} onChange={changeTab} items={[
        { value: 'incidents', label: 'Incidencias', count: data.incidents.length },
        { value: 'logs', label: 'Actividad reciente', count: data.logs.length },
        { value: 'audits', label: 'Auditoría', count: data.audits.length },
      ]}>
        <AdminFilterBar search={search} onSearch={setSearch} actions={<>
          <AdminButton size="sm" variant="ghost" onClick={reset}><RefreshCcw aria-hidden="true" size={15} />Limpiar filtros</AdminButton>
          <AdminButton size="sm" onClick={() => downloadExcel('Auditoría', exportHeaders, exported, `safe-${tab}`)} title="Exportar los registros cargados"><Download aria-hidden="true" size={15} />Exportar Excel</AdminButton>
        </>}>
          <AdminSelectFilter label={tab === 'incidents' ? 'Estado' : 'Acción'} value={status} options={statusOptions} onChange={setStatus} />
          <label className="admin-select-control"><span>{tab === 'audits' ? 'Entidad' : 'Módulo'}</span><select value={secondary} onChange={(event) => setSecondary(event.target.value)}>{secondOptions.map((option) => <option key={option} value={option}>{option === 'Todos' ? 'Todos' : tab === 'audits' ? titleCase(option) : modulo(option)}</option>)}</select></label>
          <label className="admin-select-control"><span>Desde</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="admin-select-control"><span>Hasta</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </AdminFilterBar>
        {tab === 'incidents' ? <AdminDataTable rows={incidents} columns={incidentColumns} rowKey={(row) => row.id} caption="Incidencias administrativas" filtered={Boolean(search.trim()) || status !== 'Todos' || secondary !== 'Todos' || Boolean(from) || Boolean(to)} emptyTitle="No hay incidencias registradas" emptyDescription="Los errores operativos aparecerán aquí cuando se registren." pageSize={7} itemLabel="incidencias" actionsLabel="Acciones" renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setSelected(row)} aria-label={`Ver incidencia ${row.codigo}`} title="Ver detalle"><Eye aria-hidden="true" size={16} /></AdminButton>} /> : null}
        {tab === 'logs' ? <AdminDataTable rows={logs} columns={logColumns} rowKey={(row) => row.id} caption="Actividad reciente" filtered={Boolean(search.trim()) || status !== 'Todos' || secondary !== 'Todos' || Boolean(from) || Boolean(to)} emptyTitle="No hay eventos registrados" emptyDescription="Los ingresos y acciones de los usuarios aparecerán aquí." pageSize={7} itemLabel="registros de actividad" /> : null}
        {tab === 'audits' ? <AdminDataTable rows={audits} columns={auditColumns} rowKey={(row) => row.id} caption="Auditoría de cambios" filtered={Boolean(search.trim()) || status !== 'Todos' || secondary !== 'Todos' || Boolean(from) || Boolean(to)} emptyTitle="No hay cambios registrados" emptyDescription="La auditoría conserva los cambios persistidos y redacta valores sensibles." pageSize={7} itemLabel="cambios registrados" /> : null}
        {hasMore ? <div className="flex justify-center border-t border-line/70 p-3"><AdminButton size="sm" onClick={() => { void load(offset + PAGE_SIZE, true) }} disabled={loading}>{loading ? 'Cargando…' : 'Cargar registros anteriores'}</AdminButton></div> : null}
        {loading && data ? <p className="p-3 text-center text-sm text-ink-500" role="status">Cargando más registros…</p> : null}
      </AdminTabs> : null}
    </AdminCard>
    <AdminIncidentDrawer incident={selected} onClose={() => setSelected(null)} onResolved={() => { void load(0) }} />
  </>
}
