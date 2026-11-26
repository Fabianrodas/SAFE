import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ClipboardCheck, CreditCard, ShieldCheck, UsersRound } from 'lucide-react'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { getAdminDashboardMetrics, type AdminDashboardMetrics } from '@/api/public'
import { KpiTile } from '@/portal/viz'
import { AdminPlatformChart } from './AdminPlatformChart'
import { AdminRecentActivity } from './AdminRecentActivity'

const AYUDA = {
  usuarios: 'Personas con cuenta activa en SAFE: empresas, colaboradores y administradores.',
  empresas: 'Empresas registradas con RUC dentro de la plataforma.',
  suscripciones: 'Empresas con un plan pagado o en periodo de prueba vigente.',
  profesionales: 'Colaboradores cuya postulación fue aprobada y pueden aparecer en el Marketplace.',
}

/** Variación del último mes frente al anterior en una serie mensual. */
function deltaMensual(serie: number[]): { valor: number; favorable: boolean } | null {
  if (serie.length < 2) return null
  const valor = serie[serie.length - 1]! - serie[serie.length - 2]!
  // Sin cambio no hay nada que leer: se oculta el chip en lugar de mostrar un "0" suelto.
  return valor === 0 ? null : { valor, favorable: valor > 0 }
}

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
  const suscripciones = metrics?.monthly.map((m) => m.subscriptions) ?? []
  const registrosMes = registros[registros.length - 1]
  const suscripcionesMes = suscripciones[suscripciones.length - 1]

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

    {status !== 'error' && (
      <div className="admin-kpi-grid stagger-children mt-4">
        <KpiTile
          titulo="Usuarios activos"
          ayudaTema="Usuarios activos"
          ayudaTexto={AYUDA.usuarios}
          valor={metrics?.totals.active_users ?? null}
          unidad="NUMERO"
          icon={UsersRound}
          subtitulo={registrosMes === undefined ? 'Total actual' : `${registrosMes} ${registrosMes === 1 ? 'registro' : 'registros'} este mes`}
          delta={deltaMensual(registros)}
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
          titulo="Suscripciones vigentes"
          ayudaTema="Suscripciones vigentes"
          ayudaTexto={AYUDA.suscripciones}
          valor={metrics?.totals.active_subscriptions ?? null}
          unidad="NUMERO"
          icon={CreditCard}
          subtitulo={suscripcionesMes === undefined ? 'Total actual' : `${suscripcionesMes} ${suscripcionesMes === 1 ? 'nueva' : 'nuevas'} este mes`}
          delta={deltaMensual(suscripciones)}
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

    {metrics && <AdminPlatformChart monthly={metrics.monthly} />}
    {status === 'loading' && (
      <div aria-hidden="true" className="admin-card mt-5 h-72 animate-pulse bg-surface" />
    )}
    <AdminRecentActivity />
  </>
}
