import { useDeferredValue, useMemo, useState } from 'react'
import { Download, Eye, RefreshCcw, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { filterSecurity } from '@/portal/admin/lib/adminMetrics'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { matchesQuery, uniqueValues } from '@/portal/admin/lib/filtering'
import { formatDate } from '@/portal/admin/lib/format'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminKpiCard } from '@/portal/admin/components/ui/AdminKpiCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { useAdminSecurityAlerts } from '@/portal/admin/security/AdminSecurityAlertsContext'
import type { AdminSecurityAlert } from '@/api/public'
import { AdminSecurityAlertDrawer } from './AdminSecurityAlertDrawer'

export function AdminSecurityAlertsScreen() {
  const { alerts, error, isLoading, reload } = useAdminSecurityAlerts()
  const [search, setSearch] = useState('')
  const deferred = useDeferredValue(search)
  const [severity, setSeverity] = useState('Todos')
  const [type, setType] = useState('Todos')
  const [selected, setSelected] = useState<AdminSecurityAlert | null>(null)
  const rows = useMemo(
    () => filterSecurity(alerts, severity, 'Todos').filter((row) =>
      matchesQuery(row, deferred, ['titulo', 'descripcion', 'cuenta', 'direccion_ip', 'ubicacion'])
      && (type === 'Todos' || row.tipo === type)),
    [alerts, deferred, severity, type],
  )
  const reset = () => { setSearch(''); setSeverity('Todos'); setType('Todos') }
  const columns: AdminTableColumn<AdminSecurityAlert>[] = [
    { id: 'alert', header: 'Alerta', cell: (row) => <div><strong>{row.titulo}</strong><small>{row.tipo} · {row.intentos} intentos</small></div> },
    { id: 'severity', header: 'Gravedad', cell: (row) => <AdminStatusBadge status={row.gravedad} /> },
    { id: 'ip', header: 'Dirección IP', cell: (row) => row.direccion_ip },
    { id: 'date', header: 'Umbral alcanzado', cell: (row) => formatDate(row.created_at, true) },
    { id: 'last-seen', header: 'Último intento', cell: (row) => formatDate(row.last_seen_at, true) },
  ]
  const totalAttempts = alerts.reduce((total, row) => total + row.intentos, 0)

  return <>
    <AdminPageHeader
      title="Alertas de seguridad"
      description="Muestra rachas confirmadas de intentos fallidos desde la misma IP; no identifica cuentas ni ubicación."
      actions={<Link className="admin-button admin-button--secondary admin-button--md" to="/app/admin/incidencias-auditoria">Volver a auditoría</Link>}
    />
    <div className="admin-kpi-grid mt-5">
      <AdminKpiCard item={{ title: 'Alertas activas', value: alerts.length, note: 'en la ventana de 10 minutos', icon: ShieldAlert }} />
      <AdminKpiCard item={{ title: 'Intentos observados', value: totalAttempts, note: 'en rachas calificadas', icon: ShieldAlert }} />
      <AdminKpiCard item={{ title: 'Regla de detección', value: '3 / 10 min', note: 'fallos consecutivos por IP', icon: ShieldAlert }} />
    </div>
    <AdminCard className="mt-5">
      {error ? <div className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert"><span>{error}</span><AdminButton size="sm" onClick={() => { void reload() }}>Reintentar</AdminButton></div> : null}
      {isLoading ? <p className="p-5 text-center text-sm text-ink-500" role="status">Cargando alertas de seguridad…</p> : null}
      {!isLoading && !error ? <>
        <AdminFilterBar
          search={search}
          onSearch={setSearch}
          searchPlaceholder="Alerta o dirección IP"
          actions={<>
            <AdminButton size="sm" variant="ghost" onClick={reset}><RefreshCcw aria-hidden="true" size={15} />Limpiar</AdminButton>
            <AdminButton size="sm" onClick={() => downloadExcel('Alertas de seguridad', ['Alerta', 'Tipo', 'Gravedad', 'Intentos', 'IP', 'Cuenta', 'Ubicación', 'Fecha'], rows.map((row) => [row.titulo, row.tipo, row.gravedad, row.intentos, row.direccion_ip, row.cuenta, row.ubicacion, row.created_at]), 'safe-alertas-seguridad')}>
              <Download aria-hidden="true" size={15} />Exportar Excel
            </AdminButton>
          </>}
        >
          <AdminSelectFilter label="Gravedad" value={severity} options={['Todos', ...uniqueValues(alerts, 'gravedad')]} onChange={setSeverity} />
          <AdminSelectFilter label="Tipo" value={type} options={['Todos', ...uniqueValues(alerts, 'tipo')]} onChange={setType} />
        </AdminFilterBar>
        <AdminDataTable
          rows={rows}
          columns={columns}
          rowKey={(row) => row.id}
          caption="Alertas de seguridad"
          emptyTitle="No hay alertas activas"
          emptyDescription="No se registraron tres intentos fallidos consecutivos desde una misma IP durante los últimos 10 minutos."
          pageSize={7}
          actionsLabel="Acciones de alerta"
          renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setSelected(row)} aria-label={`Ver alerta ${row.titulo}`}><Eye aria-hidden="true" size={16} /></AdminButton>}
        />
      </> : null}
    </AdminCard>
    <AdminSecurityAlertDrawer alert={selected} onClose={() => setSelected(null)} />
  </>
}
