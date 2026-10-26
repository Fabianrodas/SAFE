import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  getAdminApplications,
  getAdminManagedCompanies,
  type AdminApplicationListItem,
  type AdminManagedCompany,
} from '@/api/public'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { formatDate } from '@/portal/admin/lib/format'

type ListState<T> = {
  status: 'loading' | 'success' | 'error'
  items: T[]
}

const companyLoad: ListState<AdminManagedCompany> = { status: 'loading', items: [] }
const applicationLoad: ListState<AdminApplicationListItem> = { status: 'loading', items: [] }

export function AdminRecentActivity() {
  const [companies, setCompanies] = useState(companyLoad)
  const [applications, setApplications] = useState(applicationLoad)
  const [companyAttempt, setCompanyAttempt] = useState(0)
  const [applicationAttempt, setApplicationAttempt] = useState(0)

  useEffect(() => {
    let active = true
    void getAdminManagedCompanies({ page: 1, pageSize: 4 }).then((page) => {
      if (active) setCompanies({ status: 'success', items: page.items })
    }).catch(() => {
      if (active) setCompanies({ status: 'error', items: [] })
    })
    return () => { active = false }
  }, [companyAttempt])

  useEffect(() => {
    let active = true
    void getAdminApplications({ page: 1, pageSize: 4, order: 'recientes' }).then((page) => {
      if (active) setApplications({ status: 'success', items: page.items })
    }).catch(() => {
      if (active) setApplications({ status: 'error', items: [] })
    })
    return () => { active = false }
  }, [applicationAttempt])

  return (
    <section className="mt-5">
      <div>
        <h2 className="text-lg font-semibold text-ink-900">Actividad reciente</h2>
        <p className="mt-1 text-sm text-ink-600">Movimientos que requieren mayor seguimiento.</p>
      </div>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <AdminCard className="p-4" role="region" aria-labelledby="recent-companies-title">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-ink-900" id="recent-companies-title">Empresas recientes</h3>
            <Link className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-navy-700" to="/app/admin/usuarios?tab=companies">
              Ver todos <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-2 divide-y divide-line">
            {companies.status === 'loading' && <p className="py-3 text-sm text-ink-600" role="status" aria-label="Empresas recientes">Cargando empresas recientes…</p>}
            {companies.status === 'error' && <div className="py-3" role="alert">
              <p className="text-sm text-red-800">No se pudieron cargar las empresas recientes.</p>
              <button className="mt-2 text-sm font-semibold text-navy-700 underline" type="button" onClick={() => {
                setCompanies({ status: 'loading', items: [] })
                setCompanyAttempt((attempt) => attempt + 1)
              }}>Reintentar</button>
            </div>}
            {companies.status === 'success' && companies.items.length === 0 && <p className="py-3 text-sm text-ink-600">No hay empresas recientes.</p>}
            {companies.status === 'success' && companies.items.map((company) => <div className="flex items-center justify-between gap-3 py-3" key={company.id}>
              <div className="min-w-0">
                <strong className="block truncate text-sm text-ink-900">{company.nombre_comercial}</strong>
                <span className="text-xs text-ink-600">{company.ciudad ?? '—'} · {company.plan}</span>
              </div>
              <AdminStatusBadge status={company.subscription_state} />
            </div>)}
          </div>
        </AdminCard>

        <AdminCard className="p-4" role="region" aria-labelledby="recent-applications-title">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-ink-900" id="recent-applications-title">Solicitudes recientes</h3>
            <Link className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-navy-700" to="/app/admin/usuarios?tab=applications">
              Ver todos <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-2 divide-y divide-line">
            {applications.status === 'loading' && <p className="py-3 text-sm text-ink-600" role="status" aria-label="Solicitudes recientes">Cargando solicitudes recientes…</p>}
            {applications.status === 'error' && <div className="py-3" role="alert">
              <p className="text-sm text-red-800">No se pudieron cargar las solicitudes recientes.</p>
              <button className="mt-2 text-sm font-semibold text-navy-700 underline" type="button" onClick={() => {
                setApplications({ status: 'loading', items: [] })
                setApplicationAttempt((attempt) => attempt + 1)
              }}>Reintentar</button>
            </div>}
            {applications.status === 'success' && applications.items.length === 0 && <p className="py-3 text-sm text-ink-600">No hay solicitudes recientes.</p>}
            {applications.status === 'success' && applications.items.map((application) => <div className="flex items-center justify-between gap-3 py-3" key={application.id}>
              <div className="min-w-0">
                <strong className="block truncate text-sm text-ink-900">{application.nombres} {application.apellidos}</strong>
                <span className="text-xs text-ink-600">{application.area_especializacion} · {formatDate(application.created_at)}</span>
              </div>
              <AdminStatusBadge status={application.estado} />
            </div>)}
          </div>
        </AdminCard>
      </div>
    </section>
  )
}
