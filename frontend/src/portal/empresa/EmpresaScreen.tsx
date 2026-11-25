import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Building2,
  CalendarDays,
  Check,
  Copy,
  Globe,
  Landmark,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Scale,
  UserRound,
  Users,
} from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import { Card } from '@/portal/components/Card'

/** "2019-05-14" → "14 may 2019"; cualquier otro formato se muestra tal cual. */
function formatFechaLarga(valor: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor)
  if (!match) return valor || 'No registrada'
  const fecha = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return fecha.toLocaleDateString('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function aniosDesde(valor: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor)
  if (!match) return null
  const hoy = new Date()
  let anios = hoy.getFullYear() - Number(match[1])
  const cumplio = hoy.getMonth() + 1 > Number(match[2]) || (hoy.getMonth() + 1 === Number(match[2]) && hoy.getDate() >= Number(match[3]))
  if (!cumplio) anios -= 1
  return anios >= 0 ? anios : null
}

function textoAntiguedad(anios: number | null): string {
  if (anios === null) return '—'
  if (anios === 0) return 'Menos de 1 año'
  return `${anios} ${anios === 1 ? 'año' : 'años'}`
}

function SiNo({ valor }: { valor: string }) {
  const si = /^s[ií]/i.test(valor.trim())
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold ${
        si ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand' : 'bg-surface text-ink-700'
      }`}
    >
      {si && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
      {valor || 'No registrado'}
    </span>
  )
}

function Seccion({
  titulo,
  icono: Icono,
  children,
}: {
  titulo: string
  icono: typeof Building2
  children: ReactNode
}) {
  return (
    <Card as="section" className="rounded-2xl p-5">
      <h2 className="flex items-center gap-2.5 text-[16px] font-semibold text-ink-900">
        <span className="grid size-8 place-items-center rounded-lg bg-navy-100 text-navy-700" aria-hidden="true">
          <Icono className="size-4" />
        </span>
        {titulo}
      </h2>
      <dl className="mt-4 flex flex-col divide-y divide-line">{children}</dl>
    </Card>
  )
}

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-[13px] text-ink-500">{label}</dt>
      <dd className="min-w-0 break-words text-[14px] font-medium text-ink-900 sm:text-right">{children}</dd>
    </div>
  )
}

const ENLACE = 'text-navy-600 underline-offset-2 hover:underline dark:text-navy-100'

export function EmpresaScreen() {
  const { empresaActiva: empresa } = usePortalData()
  const navigate = useNavigate()
  const [rucCopiado, setRucCopiado] = useState(false)

  const anios = aniosDesde(empresa.general.fechaConstitucion)
  const sitio = empresa.contacto.sitioWeb?.trim()
  const sitioUrl = sitio ? (/^https?:\/\//i.test(sitio) ? sitio : `https://${sitio}`) : null

  const copiarRuc = async () => {
    try {
      await navigator.clipboard.writeText(empresa.ruc)
      setRucCopiado(true)
      window.setTimeout(() => setRucCopiado(false), 1800)
    } catch {
      setRucCopiado(false)
    }
  }

  const datosRapidos = [
    { icono: Scale, label: 'Tipo de contribuyente', valor: empresa.general.tipoContribuyente || '—' },
    { icono: Landmark, label: 'Régimen tributario', valor: empresa.fiscal.regimenTributario || '—' },
    { icono: Users, label: 'Empleados', valor: empresa.general.numeroEmpleados || '—' },
    { icono: CalendarDays, label: 'Antigüedad', valor: textoAntiguedad(anios) },
  ]

  return (
    <section className="flex flex-col gap-5">
      <Card className="flex flex-wrap items-center gap-4.5 rounded-2xl p-5 sm:p-6">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-navy-600 font-display text-xl font-bold text-white">
          {empresa.iniciales}
        </span>
        <div className="min-w-0 flex-1 basis-[min(100%,16rem)]">
          <h1 className="text-[26px] font-bold leading-tight text-ink-900">{empresa.nombre}</h1>
          <p className="mt-0.5 text-[14px] text-ink-700">{empresa.general.razonSocial}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-brand/15 px-2.5 py-1 text-[12px] font-semibold text-emerald-deep dark:text-emerald-brand">
              <span className="size-1.5 rounded-full bg-emerald-brand" aria-hidden="true" />
              {empresa.estado}
            </span>
            <button
              type="button"
              onClick={() => void copiarRuc()}
              aria-label={rucCopiado ? 'RUC copiado' : `Copiar RUC ${empresa.ruc}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] font-semibold text-ink-700 transition-colors hover:border-ink-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            >
              <span className="num">RUC {empresa.ruc}</span>
              {rucCopiado ? (
                <Check className="size-3.5 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5 text-ink-500" aria-hidden="true" />
              )}
            </button>
            {empresa.diagnostico && (
              <span className="rounded-full bg-surface px-2.5 py-1 text-[12px] font-semibold text-ink-700">
                Salud financiera: {empresa.diagnostico}
              </span>
            )}
          </div>
          <span className="sr-only" aria-live="polite">{rucCopiado ? 'RUC copiado al portapapeles' : ''}</span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/empresa/editar')}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700 transition-colors hover:bg-surface sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-white"
        >
          <Pencil className="size-4" aria-hidden="true" />
          Editar empresa
        </button>
      </Card>

      <ul className="stagger-children grid grid-cols-2 gap-3.5 lg:grid-cols-4" aria-label="Datos clave">
        {datosRapidos.map(({ icono: Icono, label, valor }) => (
          <li key={label} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
            <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-500">
              <Icono className="size-4" aria-hidden="true" />
              {label}
            </span>
            <span className="text-[17px] font-semibold leading-snug text-ink-900">{valor}</span>
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Seccion titulo="Información general" icono={Building2}>
          <Campo label="Razón social">{empresa.general.razonSocial}</Campo>
          <Campo label="Nombre comercial">{empresa.nombre}</Campo>
          <Campo label="RUC"><span className="num">{empresa.ruc}</span></Campo>
          <Campo label="Fecha de constitución">{formatFechaLarga(empresa.general.fechaConstitucion)}</Campo>
        </Seccion>

        <Seccion titulo="Información tributaria" icono={Landmark}>
          <Campo label="Régimen tributario">{empresa.fiscal.regimenTributario}</Campo>
          <Campo label="Actividad económica">{empresa.fiscal.actividadEconomica}</Campo>
          <Campo label="Obligado a llevar contabilidad"><SiNo valor={empresa.fiscal.obligadoContabilidad} /></Campo>
          <Campo label="Agente de retención"><SiNo valor={empresa.fiscal.agenteRetencion} /></Campo>
        </Seccion>

        <Seccion titulo="Contacto" icono={Mail}>
          <Campo label="Correo">
            {empresa.contacto.correo ? (
              <a href={`mailto:${empresa.contacto.correo}`} className={ENLACE}>{empresa.contacto.correo}</a>
            ) : 'No registrado'}
          </Campo>
          <Campo label="Teléfono">
            {empresa.contacto.telefono ? (
              <a href={`tel:${empresa.contacto.telefono.replace(/\s+/g, '')}`} className={`inline-flex items-center gap-1.5 ${ENLACE}`}>
                <Phone className="size-3.5" aria-hidden="true" />
                {empresa.contacto.telefono}
              </a>
            ) : 'No registrado'}
          </Campo>
          <Campo label="Sitio web">
            {sitioUrl ? (
              <a href={sitioUrl} target="_blank" rel="noreferrer noopener" className={`inline-flex items-center gap-1.5 ${ENLACE}`}>
                <Globe className="size-3.5" aria-hidden="true" />
                {sitio}
              </a>
            ) : (
              <span className="text-ink-500">No registrado</span>
            )}
          </Campo>
        </Seccion>

        <div className="flex flex-col gap-4">
          <Seccion titulo="Ubicación" icono={MapPin}>
            <Campo label="Dirección">{empresa.ubicacion.direccion}</Campo>
            <Campo label="Ciudad">{empresa.ubicacion.ciudad}</Campo>
            <Campo label="Provincia">{empresa.ubicacion.provincia}</Campo>
          </Seccion>
          <Seccion titulo="Representante legal" icono={UserRound}>
            <Campo label="Nombre">{empresa.representante.nombre}</Campo>
            <Campo label="Cédula"><span className="num">{empresa.representante.cedula}</span></Campo>
          </Seccion>
        </div>
      </div>
    </section>
  )
}
