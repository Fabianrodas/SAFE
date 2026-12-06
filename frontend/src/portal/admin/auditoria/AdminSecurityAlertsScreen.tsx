import { useDeferredValue, useMemo, useState } from 'react'
import { Download, Eye, KeyRound, RefreshCcw, ShieldAlert, Timer } from 'lucide-react'
import { filterSecurity } from '@/portal/admin/lib/adminMetrics'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { matchesQuery, uniqueValues } from '@/portal/admin/lib/filtering'
import { formatDate } from '@/portal/admin/lib/format'
import { etiqueta } from '@/portal/admin/lib/etiquetas'
import { Migas } from '@/portal/components/Migas'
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
  const { alerts, error, isLoading, lastUpdatedAt, reload } = useAdminSecurityAlerts()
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
    { id: 'alert', header: 'Alerta', cell: (row) => <div><strong>{row.titulo}</strong><small>{etiqueta(row.tipo)} · {row.intentos} intentos</small></div> },
    { id: 'severity', header: 'Gravedad', cell: (row) => <AdminStatusBadge status={row.gravedad} /> },
    { id: 'ip', header: 'Dirección IP', cell: (row) => row.direccion_ip },
    { id: 'date', header: 'Umbral alcanzado', sortValue: (row) => row.created_at, cell: (row) => formatDate(row.created_at, true) },
    { id: 'last-seen', header: 'Último intento', cell: (row) => formatDate(row.last_seen_at, true) },
  ]
  const totalAttempts = alerts.reduce((total, row) => total + row.intentos, 0)

  return <>
    <Migas etiqueta="Incidencias y auditoría" actual="Alertas de seguridad" to="/app/admin/incidencias-auditoria" />
    <AdminPageHeader
      title="Alertas de seguridad"
      description="Rachas de intentos fallidos de inicio de sesión desde una misma dirección IP. No identifican cuentas ni ubicación."
      actions={<AdminButton size="sm" onClick={() => { void reload() }} disabled={isLoading}>
        <RefreshCcw aria-hidden="true" size={15} />{isLoading ? 'Actualizando…' : 'Actualizar alertas'}
      </AdminButton>}
    />
    <div className="admin-kpi-grid mt-5">
      <AdminKpiCard item={{ title: 'Alertas activas', value: alerts.length, note: 'En los últimos 10 minutos', icon: ShieldAlert, ayuda: 'Direcciones IP que fallaron el inicio de sesión varias veces seguidas en los últimos 10 minutos.' }} />
      <AdminKpiCard item={{ title: 'Intentos observados', value: totalAttempts, note: 'Dentro de esas alertas', icon: KeyRound, ayuda: 'Suma de intentos fallidos de todas las alertas activas.' }} />
      <AdminKpiCard item={{ title: 'Regla de detección', value: '3 en 10 min', note: 'Fallos seguidos desde la misma IP', icon: Timer, ayuda: 'Se crea una alerta cuando una misma IP falla 3 veces seguidas en 10 minutos.' }} />
    </div>
    <AdminCard className="mt-5">
      {error ? <div className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-danger-soft p-3 text-[13px] text-ink-900" role="alert"><span>{error}{lastUpdatedAt ? ' Mostramos la última consulta disponible.' : ''}</span><AdminButton size="sm" onClick={() => { void reload() }} disabled={isLoading}>Reintentar</AdminButton></div> : null}
      {isLoading && !lastUpdatedAt ? <p className="p-5 text-center text-sm text-ink-500" role="status">Cargando alertas de seguridad…</p> : null}
      {lastUpdatedAt ? <p className="px-4 pt-3 text-xs text-ink-500" role="status">{error ? 'Última consulta: ' : 'Actualizado: '}{formatDate(lastUpdatedAt, true)}{isLoading ? ' · Actualizando…' : ''}</p> : null}
      {(!isLoading && !error) || alerts.length > 0 ? <>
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
          filtered={Boolean(search.trim()) || severity !== 'Todos' || type !== 'Todos'}
          emptyTitle="No hay alertas activas"
          emptyDescription="No se registraron tres intentos fallidos consecutivos desde una misma IP durante los últimos 10 minutos."
          pageSize={7}
          actionsLabel="Acciones"
          renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setSelected(row)} aria-label={`Ver alerta ${row.titulo}`}><Eye aria-hidden="true" size={16} /></AdminButton>}
        />
      </> : null}
    </AdminCard>
    <AdminSecurityAlertDrawer alert={selected} onClose={() => setSelected(null)} />
  </>
}
