import { useEffect, useState } from 'react'
import { Building2, CreditCard, ShieldCheck, UsersRound } from 'lucide-react'
import { AdminKpiCard } from '@/portal/admin/components/ui/AdminKpiCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { formatNumber } from '@/portal/admin/lib/format'
import { getAdminDashboardMetrics, type AdminDashboardMetrics } from '@/api/public'
import { AdminPlatformChart } from './AdminPlatformChart'
import { AdminRecentActivity } from './AdminRecentActivity'

const icons = [UsersRound, Building2, CreditCard, ShieldCheck]

export function AdminDashboardScreen() {
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null)
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void getAdminDashboardMetrics().then((result) => {
      if (!current) return
      setMetrics(result)
      setStatus('success')
    }).catch(() => {
      if (!current) return
      setMetrics(null)
      setStatus('error')
    })
    return () => { current = false }
  }, [attempt])

  const kpiDefinitions = [
    { title: 'Usuarios activos', value: metrics?.totals.active_users },
    { title: 'Empresas registradas', value: metrics?.totals.registered_companies },
    { title: 'Suscripciones vigentes', value: metrics?.totals.active_subscriptions },
    { title: 'Profesionales validados', value: metrics?.totals.validated_professionals },
  ]

  return <>
    <AdminPageHeader title="Dashboard" description="Supervisa la operación general de SAFE desde una vista consolidada." />
    {status === 'loading' && <p className="py-4 text-sm text-ink-600" role="status" aria-live="polite">Cargando métricas…</p>}
    {status === 'error' && <div className="my-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
      <p>No se pudieron cargar las métricas. Inténtalo de nuevo.</p>
      <button className="mt-2 font-semibold underline" type="button" onClick={() => {
        setStatus('loading')
        setAttempt((value) => value + 1)
      }}>Reintentar</button>
    </div>}
    {metrics && <>
      <div className="admin-kpi-grid">{kpiDefinitions.map((item, index) => <AdminKpiCard key={item.title} item={{
        title: item.title,
        value: formatNumber(item.value ?? 0),
        note: 'Total actual',
        icon: icons[index] ?? UsersRound,
      }} />)}</div>
      <AdminPlatformChart monthly={metrics.monthly} />
    </>}
    {!metrics && status !== 'error' && <AdminPlatformChart monthly={[]} />}
    <AdminRecentActivity />
  </>
}
