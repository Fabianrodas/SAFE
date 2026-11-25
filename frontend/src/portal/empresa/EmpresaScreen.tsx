import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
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
import type { Empresa } from '@/portal/types'
import { ProgressRing, UsageMeter } from '@/portal/viz'
import { usePlanCatalog } from '@/portal/plan/usePlanCatalog'
import { limiteDe } from '@/portal/plan/uso-model'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_EMPRESA } from './ayudas-campos'

type Grupo = 'general' | 'fiscal' | 'contacto' | 'ubicacion' | 'representante'

const GRUPOS: { key: Grupo; label: string }[] = [
  { key: 'general', label: 'General' },
  { key: 'fiscal', label: 'Fiscal' },
  { key: 'contacto', label: 'Contacto' },
  { key: 'ubicacion', label: 'Ubicación' },
  { key: 'representante', label: 'Representante' },
]

function buildCampos(empresa: Empresa, grupo: Grupo): { label: string; valor: string }[] {
  switch (grupo) {
    case 'general':
      return [
        { label: 'Razón social', valor: empresa.general.razonSocial },
        { label: 'Nombre comercial', valor: empresa.nombre },
        { label: 'RUC', valor: empresa.ruc },
        { label: 'Tipo de contribuyente', valor: empresa.general.tipoContribuyente },
        { label: 'Fecha de constitución', valor: empresa.general.fechaConstitucion },
        { label: 'Número de empleados', valor: empresa.general.numeroEmpleados },
      ]
    case 'fiscal':
      return [
        { label: 'Régimen tributario', valor: empresa.fiscal.regimenTributario },
        { label: 'Actividad económica', valor: empresa.fiscal.actividadEconomica },
        { label: 'Obligado a llevar contabilidad', valor: empresa.fiscal.obligadoContabilidad },
        { label: 'Agente de retención', valor: empresa.fiscal.agenteRetencion },
      ]
    case 'contacto':
      return [
        { label: 'Correo', valor: empresa.contacto.correo },
        { label: 'Teléfono', valor: empresa.contacto.telefono },
        { label: 'Sitio web', valor: empresa.contacto.sitioWeb || 'No registrado' },
      ]
    case 'ubicacion':
      return [
        { label: 'Provincia', valor: empresa.ubicacion.provincia },
        { label: 'Ciudad', valor: empresa.ubicacion.ciudad },
        { label: 'Dirección', valor: empresa.ubicacion.direccion },
      ]
    case 'representante':
      return [
        { label: 'Nombre', valor: empresa.representante.nombre },
        { label: 'Cédula', valor: empresa.representante.cedula },
      ]
  }
}

const SIN_DATO = new Set(['', '—', 'No registrado'])

/** Fracción de campos del perfil con valor y los campos concretos que faltan. */
function completitud(empresa: Empresa): { fraccion: number; faltantes: string[] } {
  let llenos = 0
  let total = 0
  const faltantes: string[] = []
  for (const g of GRUPOS) {
    for (const c of buildCampos(empresa, g.key)) {
      total += 1
      if (SIN_DATO.has((c.valor ?? '').trim())) faltantes.push(c.label.toLowerCase())
      else llenos += 1
    }
  }
  return { fraccion: total ? llenos / total : 0, faltantes }
}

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

function Seccion({ titulo, icono: Icono, children }: { titulo: string; icono: typeof Building2; children: ReactNode }) {
  return (
    <Card as="section" className="h-full rounded-2xl p-5">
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
  const { empresaActiva: empresa, empresas, planActivoCodigo } = usePortalData()
  const navigate = useNavigate()
  const { planes } = usePlanCatalog()
  const plan = planes.find((p) => p.codigo === planActivoCodigo)
  const limiteEmpresas = plan ? limiteDe(plan.limits.EMPRESAS) : undefined
  const [rucCopiado, setRucCopiado] = useState(false)

  const perfil = completitud(empresa)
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
      <div className="flex flex-wrap items-center gap-4.5 rounded-xl border border-line bg-card p-5">
        <span className="grid h-19 w-19 shrink-0 place-items-center rounded-2xl bg-navy-600 font-display text-2xl font-bold text-white">
          {empresa.iniciales}
        </span>
        <div className="min-w-0 flex-1 basis-[min(100%,16rem)]">
          <h1 className="text-2xl font-bold leading-tight">{empresa.nombre}</h1>
          <p className="mt-1 text-sm text-ink-700">{empresa.general.razonSocial}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-brand/15 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-deep dark:text-emerald-brand">
              <span className="size-1.5 rounded-full bg-emerald-brand" aria-hidden="true" />
              {empresa.estado.charAt(0) + empresa.estado.slice(1).toLowerCase()}
            </span>
            <span className="rounded-full bg-navy-100 px-2.5 py-1 text-[11.5px] font-semibold text-navy-700">
              {plan?.nombre ?? empresa.plan}
            </span>
            <button
              type="button"
              onClick={() => void copiarRuc()}
              aria-label={rucCopiado ? 'RUC copiado' : `Copiar RUC ${empresa.ruc}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[11.5px] font-semibold text-ink-700 transition-colors hover:border-ink-500"
            >
              <span className="num">RUC {empresa.ruc}</span>
              {rucCopiado ? (
                <Check className="size-3.5 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5 text-ink-500" aria-hidden="true" />
              )}
            </button>
          </div>
          <span className="sr-only" aria-live="polite">{rucCopiado ? 'RUC copiado al portapapeles' : ''}</span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/empresa/editar')}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700 transition-colors hover:bg-surface sm:w-auto dark:text-white"
        >
          <Pencil className="size-4" aria-hidden="true" />
          Editar empresa
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <Card as="section" padding="lg" aria-labelledby="perfil-completo" className="flex items-center gap-5">
          <ProgressRing valor={perfil.fraccion} etiqueta={`${Math.round(perfil.fraccion * 100)} %`} detalle="completo" tamano="md" tono="neutro" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 id="perfil-completo" className="text-[16px] font-semibold text-ink-900">Perfil de la empresa</h2>
              <AyudaInfo tema="Perfil de la empresa" texto={AYUDA_EMPRESA.completitud} />
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
              {perfil.faltantes.length === 0
                ? 'Todos los datos están completos.'
                : `Falta${perfil.faltantes.length === 1 ? '' : 'n'}: ${perfil.faltantes.join(', ')}.`}
            </p>
            {perfil.faltantes.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('/app/empresa/editar')}
                className="mt-2 inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-navy-600 hover:underline dark:text-navy-100"
              >
                Completar perfil
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </Card>
        <Card as="section" padding="lg" aria-labelledby="plan-resumen" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 id="plan-resumen" className="text-[16px] font-semibold text-ink-900">{plan?.nombre ?? empresa.plan}</h2>
              <AyudaInfo tema="Uso del plan" texto={AYUDA_EMPRESA.planEmpresas} />
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/plan')}
              className="inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-navy-600 hover:underline dark:text-navy-100"
            >
              Ver plan
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          {limiteEmpresas !== undefined ? (
            <UsageMeter etiqueta="Empresas registradas" usado={empresas.length} limite={limiteEmpresas} />
          ) : (
            <p className="text-[13px] text-ink-500">{empresas.length} {empresas.length === 1 ? 'empresa registrada' : 'empresas registradas'}.</p>
          )}
          {plan && <p className="text-[12px] text-ink-500">{plan.simulaciones} · {plan.soporte}</p>}
        </Card>
      </div>

      <ul className="stagger-children grid grid-cols-2 gap-3.5 lg:grid-cols-4" aria-label="Datos clave">
        {datosRapidos.map(({ icono: Icono, label, valor }) => (
          <li key={label} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
            <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-500">
              <Icono className="size-4" aria-hidden="true" />
              {label}
            </span>
            <span className="text-[16px] font-semibold leading-snug text-ink-900">{valor}</span>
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
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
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
              <button
                type="button"
                onClick={() => navigate('/app/empresa/editar')}
                className="text-[13px] font-semibold text-navy-600 hover:underline dark:text-navy-100"
              >
                Agregar sitio web
              </button>
            )}
          </Campo>
        </Seccion>

        <Seccion titulo="Ubicación" icono={MapPin}>
          <Campo label="Dirección">{empresa.ubicacion.direccion}</Campo>
          <Campo label="Ciudad">{empresa.ubicacion.ciudad}</Campo>
          <Campo label="Provincia">{empresa.ubicacion.provincia}</Campo>
        </Seccion>
        <div className="md:col-span-2 xl:col-span-1">
          <Seccion titulo="Representante legal" icono={UserRound}>
            <Campo label="Nombre">{empresa.representante.nombre}</Campo>
            <Campo label="Cédula"><span className="num">{empresa.representante.cedula}</span></Campo>
          </Seccion>
        </div>
      </div>
    </section>
  )
}
