import { useId, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Globe,
  Landmark,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Store,
  UserRound,
} from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import { Card } from '@/portal/components/Card'
import type { Empresa } from '@/portal/types'
import { ProgressRing, UsageMeter } from '@/portal/viz'
import { usePlanCatalog } from '@/portal/plan/usePlanCatalog'
import { limiteDe } from '@/portal/plan/uso-model'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_EMPRESA } from './ayudas-campos'

type TabKey = 'general' | 'fiscal' | 'contacto' | 'ubicacion' | 'representante'

const TABS: { key: TabKey; label: string; icono: typeof Building2 }[] = [
  { key: 'general', label: 'General', icono: Building2 },
  { key: 'fiscal', label: 'Fiscal', icono: Landmark },
  { key: 'contacto', label: 'Contacto', icono: Mail },
  { key: 'ubicacion', label: 'Ubicación', icono: MapPin },
  { key: 'representante', label: 'Representante', icono: UserRound },
]

type TipoCampo = 'texto' | 'fecha' | 'sino' | 'correo' | 'telefono' | 'web' | 'numero'

function buildCampos(empresa: Empresa, tab: TabKey): { label: string; valor: string; tipo?: TipoCampo }[] {
  switch (tab) {
    case 'general':
      return [
        { label: 'Razón social', valor: empresa.general.razonSocial },
        { label: 'Nombre comercial', valor: empresa.nombre },
        { label: 'RUC', valor: empresa.ruc, tipo: 'numero' },
        { label: 'Tipo de contribuyente', valor: empresa.general.tipoContribuyente },
        { label: 'Fecha de constitución', valor: empresa.general.fechaConstitucion, tipo: 'fecha' },
        { label: 'Número de empleados', valor: empresa.general.numeroEmpleados, tipo: 'numero' },
      ]
    case 'fiscal':
      return [
        { label: 'Régimen tributario', valor: empresa.fiscal.regimenTributario },
        { label: 'Actividad económica', valor: empresa.fiscal.actividadEconomica },
        { label: 'Obligado a llevar contabilidad', valor: empresa.fiscal.obligadoContabilidad, tipo: 'sino' },
        { label: 'Agente de retención', valor: empresa.fiscal.agenteRetencion, tipo: 'sino' },
      ]
    case 'contacto':
      return [
        { label: 'Correo', valor: empresa.contacto.correo, tipo: 'correo' },
        { label: 'Teléfono', valor: empresa.contacto.telefono, tipo: 'telefono' },
        { label: 'Sitio web', valor: empresa.contacto.sitioWeb || 'No registrado', tipo: 'web' },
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
        { label: 'Cédula', valor: empresa.representante.cedula, tipo: 'numero' },
      ]
  }
}

const SIN_DATO = new Set(['', '—', 'No registrado'])
const vacio = (valor: string | undefined) => SIN_DATO.has((valor ?? '').trim())
const TAMANO_LABELS: Record<string, string> = {
  MICRO: 'Microempresa', PEQUENA: 'Pequeña', MEDIANA: 'Mediana', GRANDE: 'Grande',
}

function clasificacionEmpresa(empresa: Empresa) {
  if (empresa.clasificacionTamano) return empresa.clasificacionTamano
  const employees = Number(empresa.general.numeroEmpleados) || 0
  const tamano = employees <= 9 ? 'MICRO' : employees <= 49 ? 'PEQUENA' : employees <= 199 ? 'MEDIANA' : 'GRANDE'
  return { tamano, fuente: 'PERSONAL_REGISTRADO' as const, periodoVentasAnuales: null, ventasAnuales: null }
}

function resumenClasificacion(empresa: Empresa): string {
  const classification = clasificacionEmpresa(empresa)
  if (classification.fuente === 'VENTAS_ANUALES_DECLARADAS' && classification.periodoVentasAnuales) {
    const sales = Number(classification.ventasAnuales ?? 0).toLocaleString('es-EC', {
      style: 'currency', currency: 'USD', minimumFractionDigits: 2,
    })
    return `Estimación basada en ventas declaradas de ${sales} para ${classification.periodoVentasAnuales}.`
  }
  if (classification.ventasAnuales !== null && classification.periodoVentasAnuales) {
    return `Declaraste ventas de USD 0 para ${classification.periodoVentasAnuales}; por eso SAFE estima el tamaño con el personal registrado.`
  }
  return 'Estimación basada en el personal registrado; agrega ventas de un ejercicio cerrado para usar ese criterio cuando estén disponibles.'
}

/** Fracción de campos del perfil con valor, los campos que faltan y en qué pestaña están. */
function completitud(empresa: Empresa): { fraccion: number; faltantes: string[]; tabsPendientes: Set<TabKey> } {
  let llenos = 0
  let total = 0
  const faltantes: string[] = []
  const tabsPendientes = new Set<TabKey>()
  for (const t of TABS) {
    for (const c of buildCampos(empresa, t.key)) {
      total += 1
      if (vacio(c.valor)) {
        faltantes.push(c.label.toLowerCase())
        tabsPendientes.add(t.key)
      } else {
        llenos += 1
      }
    }
  }
  return { fraccion: total ? llenos / total : 0, faltantes, tabsPendientes }
}

/** "2019-05-14" → "14 may 2019 · hace 7 años"; cualquier otro formato se muestra tal cual. */
function formatFecha(valor: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor)
  if (!match) return valor
  const [anio, mes, dia] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const texto = new Date(Date.UTC(anio, mes - 1, dia))
    .toLocaleDateString('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const hoy = new Date()
  let anios = hoy.getFullYear() - anio
  if (hoy.getMonth() + 1 < mes || (hoy.getMonth() + 1 === mes && hoy.getDate() < dia)) anios -= 1
  return anios > 0 ? `${texto} · hace ${anios} ${anios === 1 ? 'año' : 'años'}` : texto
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
      {valor}
    </span>
  )
}

const ENLACE = 'inline-flex items-center gap-1.5 text-navy-600 underline-offset-2 hover:underline'

function ValorCampo({ valor, tipo = 'texto', onCompletar }: { valor: string; tipo?: TipoCampo; onCompletar: () => void }): ReactNode {
  if (vacio(valor)) {
    return (
      <button type="button" onClick={onCompletar} className="inline-flex items-center gap-1 text-[13px] font-semibold text-navy-600 hover:underline">
        Agregar dato
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </button>
    )
  }
  switch (tipo) {
    case 'fecha':
      return formatFecha(valor)
    case 'sino':
      return <SiNo valor={valor} />
    case 'numero':
      return <span className="num">{valor}</span>
    case 'correo':
      return <a href={`mailto:${valor}`} className={ENLACE}><Mail className="size-3.5" aria-hidden="true" />{valor}</a>
    case 'telefono':
      return <a href={`tel:${valor.replace(/\s+/g, '')}`} className={ENLACE}><Phone className="size-3.5" aria-hidden="true" />{valor}</a>
    case 'web': {
      const url = /^https?:\/\//i.test(valor) ? valor : `https://${valor}`
      return <a href={url} target="_blank" rel="noreferrer noopener" className={ENLACE}><Globe className="size-3.5" aria-hidden="true" />{valor}</a>
    }
    default:
      return valor
  }
}

export function EmpresaScreen() {
  const { empresaActiva, empresas, planActivoCodigo } = usePortalData()
  const [tab, setTab] = useState<TabKey>('general')
  const [rucCopiado, setRucCopiado] = useState(false)
  const navigate = useNavigate()
  const tabsId = useId()
  const { planes } = usePlanCatalog()
  const plan = planes.find((p) => p.codigo === planActivoCodigo)
  const limiteEmpresas = plan ? limiteDe(plan.limits.EMPRESAS) : undefined

  const campos = buildCampos(empresaActiva, tab)
  const perfil = completitud(empresaActiva)
  const irAEditar = () => navigate('/app/empresa/editar')

  const copiarRuc = async () => {
    try {
      await navigator.clipboard.writeText(empresaActiva.ruc)
      setRucCopiado(true)
      window.setTimeout(() => setRucCopiado(false), 1800)
    } catch {
      setRucCopiado(false)
    }
  }

  const resumen = [
    {
      icono: Landmark,
      titulo: 'Régimen tributario',
      valor: empresaActiva.fiscal.regimenTributario,
      detalle: <>Obligado a contabilidad <SiNo valor={empresaActiva.fiscal.obligadoContabilidad} /></>,
    },
    {
      icono: Store,
      titulo: 'Actividad económica',
      valor: empresaActiva.fiscal.actividadEconomica,
      detalle: <>Agente de retención <SiNo valor={empresaActiva.fiscal.agenteRetencion} /></>,
    },
    {
      icono: UserRound,
      titulo: 'Representante legal',
      valor: empresaActiva.representante.nombre,
      detalle: <>Cédula <span className="num font-medium text-ink-700">{empresaActiva.representante.cedula}</span></>,
    },
  ]

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4.5 rounded-xl border border-line bg-card p-5">
        <span className="grid h-19 w-19 shrink-0 place-items-center rounded-2xl bg-navy-600 font-display text-2xl font-bold text-white shadow-[var(--shadow-card)]">
          {empresaActiva.iniciales}
        </span>
        <div className="min-w-0 flex-1 basis-[min(100%,16rem)]">
          <h1 className="text-2xl font-bold leading-tight">{empresaActiva.nombre}</h1>
          <p className="mt-1 text-sm text-ink-700">{empresaActiva.general.razonSocial}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-brand/15 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-deep dark:text-emerald-brand">
              <span className="relative flex size-1.5" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-brand opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex size-1.5 rounded-full bg-emerald-brand" />
              </span>
              {empresaActiva.estado.charAt(0) + empresaActiva.estado.slice(1).toLowerCase()}
            </span>
            <span className="rounded-full bg-navy-100 px-2.5 py-1 text-[11.5px] font-semibold text-navy-700">
              {plan?.nombre ?? empresaActiva.plan}
            </span>
            <button
              type="button"
              onClick={() => void copiarRuc()}
              aria-label={rucCopiado ? 'RUC copiado' : `Copiar RUC ${empresaActiva.ruc}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[11.5px] font-semibold text-ink-700 transition-colors hover:border-ink-500"
            >
              <span className="num">RUC {empresaActiva.ruc}</span>
              {rucCopiado
                ? <Check className="size-3.5 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
                : <Copy className="size-3.5 text-ink-500" aria-hidden="true" />}
            </button>
          </div>
          <span className="sr-only" aria-live="polite">{rucCopiado ? 'RUC copiado al portapapeles' : ''}</span>
        </div>
        <button
          type="button"
          onClick={irAEditar}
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
            <div className="flex items-center gap-1.5"><h2 id="perfil-completo" className="text-[16px] font-semibold text-ink-900">Perfil de la empresa</h2><AyudaInfo tema="Perfil de la empresa" texto={AYUDA_EMPRESA.completitud} /></div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
              {perfil.faltantes.length === 0
                ? 'Todos los datos están completos.'
                : `Falta${perfil.faltantes.length === 1 ? '' : 'n'}: ${perfil.faltantes.join(', ')}.`}
            </p>
            {perfil.faltantes.length > 0 && (
              <button type="button" onClick={irAEditar} className="mt-2 inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-navy-600 hover:underline">
                Completar perfil
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </Card>
        <Card as="section" padding="lg" aria-labelledby="plan-resumen" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5"><h2 id="plan-resumen" className="text-[16px] font-semibold text-ink-900">{plan?.nombre ?? empresaActiva.plan}</h2><AyudaInfo tema="Uso del plan" texto={AYUDA_EMPRESA.planEmpresas} /></div>
            <button type="button" onClick={() => navigate('/app/plan')} className="inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-navy-600 hover:underline">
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

      <div className="stagger-children grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {resumen.map(({ icono: Icono, titulo, valor, detalle }) => (
          <Card key={titulo} className="flex flex-col gap-2">
            <p className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-500">
              <span className="grid size-7 place-items-center rounded-lg bg-navy-100 text-navy-700" aria-hidden="true">
                <Icono className="size-4" />
              </span>
              {titulo}
            </p>
            <p className="text-[15px] font-semibold leading-snug text-ink-900">{valor}</p>
            <p className="mt-auto flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-500">{detalle}</p>
          </Card>
        ))}
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <div
          role="tablist"
          aria-label="Datos de la empresa"
          className="flex gap-1 overflow-x-auto border-b border-line px-3 [scrollbar-width:none]"
        >
          {TABS.map((t, i) => {
            const activo = tab === t.key
            const pendiente = perfil.tabsPendientes.has(t.key)
            const Icono = t.icono
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`${tabsId}-${t.key}`}
                aria-selected={activo}
                aria-controls={`${tabsId}-panel`}
                tabIndex={activo ? 0 : -1}
                onClick={() => setTab(t.key)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
                  const siguiente = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!
                  setTab(siguiente.key)
                  document.getElementById(`${tabsId}-${siguiente.key}`)?.focus()
                }}
                className={`relative -mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-3 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                  activo ? 'border-navy-600 text-ink-900 dark:border-navy-100' : 'border-transparent text-ink-500 hover:text-ink-900'
                }`}
              >
                <Icono className={`size-4 transition-colors ${activo ? 'text-navy-600' : ''}`} aria-hidden="true" />
                {t.label}
                {pendiente && (
                  <span className="size-1.5 rounded-full bg-amber-brand" aria-label="tiene datos pendientes" />
                )}
              </button>
            )
          })}
        </div>
        {tab === 'general' ? (
          <aside className="border-b border-line bg-surface/60 px-4 py-3.5 sm:px-6" aria-label="Tamaño estimado de empresa">
            <h3 className="text-sm font-semibold text-ink-900">
              Tamaño estimado: {TAMANO_LABELS[clasificacionEmpresa(empresaActiva).tamano] ?? 'Sin clasificar'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-600">{resumenClasificacion(empresaActiva)}</p>
          </aside>
        ) : null}
        <dl
          key={tab}
          role="tabpanel"
          id={`${tabsId}-panel`}
          aria-labelledby={`${tabsId}-${tab}`}
          className="animate-safe-step grid grid-cols-1 gap-x-6 gap-y-2 p-4 sm:grid-cols-2"
        >
          {campos.map((c) => (
            <div key={c.label} className="min-w-0 rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:border-line hover:bg-surface/60">
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">{c.label}</dt>
              <dd className="mt-1.5 break-words text-[14.5px] font-medium leading-relaxed text-ink-900">
                <ValorCampo valor={c.valor} tipo={c.tipo} onCompletar={irAEditar} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </section>
  )
}
