import { useEffect, useState } from 'react'
import { ArrowRight, Building2, ClipboardCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  getAdminApplications,
  getAdminManagedCompanies,
  type AdminApplicationListItem,
  type AdminManagedCompany,
} from '@/api/public'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { getAdminStatusTone } from '@/portal/admin/lib/status-tone'
import { formatDate } from '@/portal/admin/lib/format'

type ListState<T> = {
  status: 'loading' | 'success' | 'error'
  items: T[]
}

/** Estado del backend en lenguaje natural: "EN_REVISION" → "En revisión". */
const ESTADO_LEGIBLE: Record<string, string> = {
  EN_REVISION: 'En revisión',
  PRUEBA: 'En prueba',
  SIN_SUSCRIPCION: 'Sin suscripción',
}

function estadoLegible(estado: string): string {
  const conocido = ESTADO_LEGIBLE[estado.toUpperCase()]
  if (conocido) return conocido
  const texto = estado.replace(/_/g, ' ').toLowerCase()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

const TONO_PILL: Record<ReturnType<typeof getAdminStatusTone>, string> = {
  success: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  warning: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  danger: 'bg-destructive/12 text-destructive',
  info: 'bg-navy-500/12 text-navy-600 dark:text-navy-100',
  neutral: 'bg-surface text-ink-700',
}

function EstadoPill({ estado }: { estado: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONO_PILL[getAdminStatusTone(estado)]}`}>
      {estadoLegible(estado)}
    </span>
  )
}

function Avatar({ texto, tono }: { texto: string; tono: string }) {
  const iniciales = texto.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
  return (
    <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-lg bg-linear-to-br text-[12px] font-bold text-white ${tono}`}>
      {iniciales}
    </span>
  )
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
    <section className="mt-5 min-w-0">
      <div>
        <h2 className="text-[16px] font-semibold text-ink-900">Actividad reciente</h2>
        <p className="mt-0.5 text-[13px] text-ink-500">Lo último que llegó a la plataforma y conviene revisar.</p>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AdminCard className="flex flex-col p-4 sm:p-5" role="region" aria-labelledby="recent-companies-title">
          <div className="flex items-center gap-2">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink-900" id="recent-companies-title"><Building2 className="size-4 text-ink-500" aria-hidden="true" />Empresas recientes</h3>
          </div>
          <div className="mt-2 mb-3 divide-y divide-line">
            {companies.status === 'loading' && <p className="py-3 text-sm text-ink-600" role="status" aria-label="Empresas recientes">Cargando empresas recientes…</p>}
            {companies.status === 'error' && <div className="py-3" role="alert">
              <p className="text-[13.5px] text-ink-900">No se pudieron cargar las empresas recientes.</p>
              <button className="mt-2 min-h-9 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-900" type="button" onClick={() => {
                setCompanies({ status: 'loading', items: [] })
                setCompanyAttempt((attempt) => attempt + 1)
              }}>Reintentar</button>
            </div>}
            {companies.status === 'success' && companies.items.length === 0 && <p className="py-6 text-center text-[13px] text-ink-500">No hay empresas recientes.</p>}
            {companies.status === 'success' && companies.items.map((company) => <div className="flex items-center gap-3 py-3" key={company.id}>
              <Avatar texto={company.nombre_comercial} tono="from-navy-500 to-navy-700" />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[14px] font-semibold text-ink-900">{company.nombre_comercial}</strong>
                <span className="text-[12.5px] text-ink-500">{company.ciudad ?? 'Sin ciudad'} · {company.plan}</span>
              </div>
              <EstadoPill estado={company.subscription_state} />
            </div>)}
          </div>
          <Link
            className="mt-auto flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-line text-[13px] font-semibold text-ink-700 transition-colors hover:bg-surface"
            to="/app/admin/usuarios?tab=companies"
          >
            Ver todas las empresas <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </AdminCard>

        <AdminCard className="flex flex-col p-4 sm:p-5" role="region" aria-labelledby="recent-applications-title">
          <div className="flex items-center gap-2">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink-900" id="recent-applications-title"><ClipboardCheck className="size-4 text-ink-500" aria-hidden="true" />Solicitudes recientes</h3>
          </div>
          <div className="mt-2 mb-3 divide-y divide-line">
            {applications.status === 'loading' && <p className="py-3 text-sm text-ink-600" role="status" aria-label="Solicitudes recientes">Cargando solicitudes recientes…</p>}
            {applications.status === 'error' && <div className="py-3" role="alert">
              <p className="text-[13.5px] text-ink-900">No se pudieron cargar las solicitudes recientes.</p>
              <button className="mt-2 min-h-9 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-900" type="button" onClick={() => {
                setApplications({ status: 'loading', items: [] })
                setApplicationAttempt((attempt) => attempt + 1)
              }}>Reintentar</button>
            </div>}
            {applications.status === 'success' && applications.items.length === 0 && <p className="py-6 text-center text-[13px] text-ink-500">No hay solicitudes recientes.</p>}
            {applications.status === 'success' && applications.items.map((application) => <div className="flex items-center gap-3 py-3" key={application.id}>
              <Avatar texto={`${application.nombres} ${application.apellidos}`} tono="from-emerald-brand to-emerald-deep" />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[14px] font-semibold text-ink-900">{application.nombres} {application.apellidos}</strong>
                <span className="text-[12.5px] text-ink-500">{application.area_especializacion} · {formatDate(application.created_at)}</span>
              </div>
              <EstadoPill estado={application.estado} />
            </div>)}
          </div>
          <Link
            className="mt-auto flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-line text-[13px] font-semibold text-ink-700 transition-colors hover:bg-surface"
            to="/app/admin/usuarios?tab=applications"
          >
            Ver todas las postulaciones <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </AdminCard>
      </div>
    </section>
  )
}
