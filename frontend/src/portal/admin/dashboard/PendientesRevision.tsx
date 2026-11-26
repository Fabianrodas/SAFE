import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, CircleCheck, ClipboardCheck, ShieldAlert, TriangleAlert, UserX, type LucideIcon } from 'lucide-react'
import { getAdminApplications, getAdminDeletionRequests, getAdminOperationsAudit } from '@/api/public'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { useAdminSecurityAlerts } from '@/portal/admin/security/AdminSecurityAlertsContext'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_DASHBOARD_ADMIN } from './ayudas-campos'

type Conteos = { postulaciones: number | null; eliminaciones: number | null; incidencias: number | null }

const valor = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null)

/** Cola de lo que espera una decisión del administrador, con acceso directo a cada lista. */
export function PendientesRevision() {
  const { alerts } = useAdminSecurityAlerts()
  const [conteos, setConteos] = useState<Conteos | null>(null)

  useEffect(() => {
    let vigente = true
    void Promise.allSettled([
      getAdminApplications({ page: 1, pageSize: 1, state: 'PENDIENTE' }),
      getAdminApplications({ page: 1, pageSize: 1, state: 'EN_REVISION' }),
      getAdminDeletionRequests({ page: 1, pageSize: 1, state: 'PENDIENTE' }),
      getAdminOperationsAudit(),
    ]).then(([pendientes, enRevision, eliminaciones, auditoria]) => {
      if (!vigente) return
      const p = valor(pendientes)
      const r = valor(enRevision)
      const a = valor(auditoria)
      setConteos({
        postulaciones: p || r ? (p?.total ?? 0) + (r?.total ?? 0) : null,
        eliminaciones: valor(eliminaciones)?.total ?? null,
        incidencias: a ? a.incidents.filter((i) => i.estado === 'ABIERTA').length : null,
      })
    })
    return () => { vigente = false }
  }, [])

  const filas: { id: string; icono: LucideIcon; etiqueta: string; total: number | null; to: string }[] = [
    { id: 'postulaciones', icono: ClipboardCheck, etiqueta: 'Postulaciones por revisar', total: conteos?.postulaciones ?? null, to: '/app/admin/usuarios?tab=applications' },
    { id: 'eliminaciones', icono: UserX, etiqueta: 'Solicitudes de eliminación', total: conteos?.eliminaciones ?? null, to: '/app/admin/usuarios?tab=deletions' },
    { id: 'incidencias', icono: TriangleAlert, etiqueta: 'Incidencias abiertas', total: conteos?.incidencias ?? null, to: '/app/admin/incidencias-auditoria' },
    { id: 'alertas', icono: ShieldAlert, etiqueta: 'Alertas de seguridad', total: alerts.length, to: '/app/admin/alertas-seguridad' },
  ]
  const alDia = conteos !== null && filas.every((f) => f.total === 0)

  return (
    <AdminCard className="flex flex-col p-4 sm:p-5" role="region" aria-labelledby="pendientes-revision-titulo">
      <div className="flex items-center gap-1.5">
        <h3 id="pendientes-revision-titulo" className="text-[15px] font-semibold text-ink-900">Pendientes de revisar</h3>
        <AyudaInfo tema="Pendientes de revisar" texto={AYUDA_DASHBOARD_ADMIN.pendientes} />
      </div>
      {alDia && (
        <p className="mt-2 flex items-center gap-1.5 text-[13px] text-ink-700">
          <CircleCheck className="size-4 text-navy-600 dark:text-navy-100" aria-hidden="true" /> Todo al día: nada espera una decisión.
        </p>
      )}
      <ul className="mt-2 divide-y divide-line">
        {filas.map(({ id, icono: Icono, etiqueta, total, to }) => (
          <li key={id}>
            <Link to={to} className="group flex min-h-12 items-center gap-3 rounded-lg py-2.5 transition-colors hover:bg-surface/70">
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-ink-700">
                <Icono className="size-4" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1 text-[13.5px] font-medium text-ink-900">{etiqueta}</span>
              <span
                className={`num min-w-7 rounded-full px-2 py-0.5 text-center text-[12.5px] font-semibold ${total ? 'bg-navy-600 text-white' : 'bg-surface text-ink-700'}`}
                aria-label={total === null ? 'sin dato' : `${total} pendientes`}
              >
                {conteos === null && id !== 'alertas' ? '…' : total ?? '—'}
              </span>
              <ChevronRight className="size-4 text-ink-500 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </AdminCard>
  )
}
