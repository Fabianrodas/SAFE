import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ClipboardCheck, CreditCard, ShieldCheck, UsersRound } from 'lucide-react'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { getAdminDashboardMetrics, type AdminDashboardMetrics } from '@/api/public'
import { KpiTile } from '@/portal/viz'
import { BarraVista } from '@/portal/vista/BarraVista'
import { deltaConteo, textoRangoDias } from '@/portal/vista/periodos'
import { useVista } from '@/portal/vista/useVista'
import { AdminPlatformChart } from './AdminPlatformChart'
import { AdminRecentActivity } from './AdminRecentActivity'
import { AYUDA_DASHBOARD_ADMIN } from './ayudas-campos'
import { PendientesRevision } from './PendientesRevision'

const AYUDA = AYUDA_DASHBOARD_ADMIN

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

  const registros = metrics?.monthly.map((m) => m.registrations) ?? []
  const suscripciones = metrics?.monthly.map((m) => m.paid_subscriptions) ?? []
  const [vista, setVista] = useVista()
  const comparacion = metrics?.comparisons.find((item) => item.vista === vista)
  const rango = comparacion && textoRangoDias(comparacion.desde, comparacion.hasta)
  const referencia = comparacion ? textoRangoDias(comparacion.anterior_desde, comparacion.anterior_hasta) : ''

  return <>
    <AdminPageHeader
      title="Dashboard"
      description="Supervisa la operación general de SAFE desde una vista consolidada."
      actions={<>
        <Link
          to="/app/admin/usuarios?tab=companies"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
        >
          <Building2 className="size-4" aria-hidden="true" />
          Ver empresas
        </Link>
        <Link
          to="/app/admin/usuarios?tab=applications"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy-600 px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-navy-700"
        >
          <ClipboardCheck className="size-4" aria-hidden="true" />
          Revisar postulaciones
        </Link>
      </>}
    />

    {status === 'loading' && <p className="sr-only" role="status" aria-live="polite">Cargando métricas…</p>}
    {status === 'error' && <div className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/8 p-4 text-[13.5px] text-ink-900" role="alert">
      <p>No se pudieron cargar las métricas. Inténtalo de nuevo.</p>
      <button className="min-h-10 rounded-lg border border-line bg-card px-3 font-semibold text-ink-900" type="button" onClick={() => {
        setStatus('loading')
        setAttempt((value) => value + 1)
      }}>Reintentar</button>
    </div>}

    {comparacion && (
      <div className="mt-4">
        <BarraVista
          vista={vista}
          onCambio={setVista}
          nota={{ texto: comparacion.registrations_previous === null ? `${rango}. SAFE aún no operaba en todo el periodo ${referencia}.` : `${rango} frente a ${referencia}.` }}
        />
      </div>
    )}
    {status !== 'error' && (
      <div className="admin-kpi-grid stagger-children mt-4">
        <KpiTile
          titulo="Usuarios activos"
          ayudaTema="Usuarios activos"
          ayudaTexto={AYUDA.usuarios}
          valor={metrics?.totals.active_users ?? null}
          unidad="NUMERO"
          icon={UsersRound}
          subtitulo={comparacion ? `${comparacion.registrations} ${comparacion.registrations === 1 ? 'registro' : 'registros'} en ${rango}` : 'Total actual'}
          delta={comparacion ? deltaConteo(comparacion.registrations, comparacion.registrations_previous, referencia) : null}
          serie={registros}
          href="/app/admin/usuarios"
          cargando={status === 'loading'}
        />
        <KpiTile
          titulo="Empresas registradas"
          ayudaTema="Empresas registradas"
          ayudaTexto={AYUDA.empresas}
          valor={metrics?.totals.registered_companies ?? null}
          unidad="NUMERO"
          icon={Building2}
          subtitulo="Total actual"
          href="/app/admin/usuarios?tab=companies"
          cargando={status === 'loading'}
        />
        <KpiTile
          titulo="Suscripciones pagadas vigentes"
          ayudaTema="Suscripciones vigentes"
          ayudaTexto={AYUDA.suscripciones}
          valor={metrics?.totals.active_subscriptions ?? null}
          unidad="NUMERO"
          icon={CreditCard}
          subtitulo={comparacion ? `${comparacion.paid_subscriptions} ${comparacion.paid_subscriptions === 1 ? 'pagada' : 'pagadas'} en ${rango}` : 'Total actual'}
          delta={comparacion ? deltaConteo(comparacion.paid_subscriptions, comparacion.paid_subscriptions_previous, referencia) : null}
          serie={suscripciones}
          cargando={status === 'loading'}
        />
        <KpiTile
          titulo="Profesionales validados"
          ayudaTema="Profesionales validados"
          ayudaTexto={AYUDA.profesionales}
          valor={metrics?.totals.validated_professionals ?? null}
          unidad="NUMERO"
          icon={ShieldCheck}
          subtitulo="Disponibles para el Marketplace"
          href="/app/admin/usuarios?tab=collaborators"
          cargando={status === 'loading'}
        />
      </div>
    )}

    {metrics && <AdminPlatformChart monthly={metrics.monthly} comparacion={comparacion} />}
    {status === 'loading' && (
      <div aria-hidden="true" className="admin-card mt-5 h-72 animate-pulse bg-surface" />
    )}
    <AdminRecentActivity extra={<PendientesRevision />} />
  </>
}
