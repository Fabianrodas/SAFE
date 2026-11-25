import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePortalData } from '@/portal/PortalDataContext'
import { Card } from '@/portal/components/Card'
import type { Empresa } from '@/portal/types'
import { ProgressRing, UsageMeter } from '@/portal/viz'
import { usePlanCatalog } from '@/portal/plan/usePlanCatalog'
import { limiteDe } from '@/portal/plan/uso-model'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_EMPRESA } from './ayudas-campos'

type TabKey = 'general' | 'fiscal' | 'contacto' | 'ubicacion' | 'representante'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'general', label: 'General' },
  { key: 'fiscal', label: 'Fiscal' },
  { key: 'contacto', label: 'Contacto' },
  { key: 'ubicacion', label: 'Ubicación' },
  { key: 'representante', label: 'Representante' },
]

function buildCampos(empresa: Empresa, tab: TabKey): { label: string; valor: string }[] {
  switch (tab) {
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

/** Fracción de campos del perfil con valor y las pestañas que tienen campos pendientes. */
function completitud(empresa: Empresa): { fraccion: number; pendientes: string[] } {
  let llenos = 0
  let total = 0
  const pendientes: string[] = []
  for (const t of TABS) {
    const campos = buildCampos(empresa, t.key)
    const vacios = campos.filter((c) => SIN_DATO.has((c.valor ?? '').trim())).length
    total += campos.length
    llenos += campos.length - vacios
    if (vacios > 0) pendientes.push(t.label)
  }
  return { fraccion: total ? llenos / total : 0, pendientes }
}

export function EmpresaScreen() {
  const { empresaActiva, empresas, planActivoCodigo } = usePortalData()
  const [tab, setTab] = useState<TabKey>('general')
  const navigate = useNavigate()
  const { planes } = usePlanCatalog()
  const plan = planes.find((p) => p.codigo === planActivoCodigo)
  const limiteEmpresas = plan ? limiteDe(plan.limits.EMPRESAS) : undefined

  const campos = buildCampos(empresaActiva, tab)
  const perfil = completitud(empresaActiva)

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4.5 rounded-xl border border-line bg-card p-5">
        <span className="grid h-19 w-19 shrink-0 place-items-center rounded-2xl bg-navy-100 font-display text-2xl font-bold text-navy-700">
          {empresaActiva.iniciales}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-tight">{empresaActiva.nombre}</h1>
          <p className="mt-1 text-sm text-ink-700">{empresaActiva.general.razonSocial}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <span className="rounded-full bg-emerald-soft px-2.5 py-1 text-[11.5px] font-semibold text-emerald-deep">
              {empresaActiva.estado.charAt(0) + empresaActiva.estado.slice(1).toLowerCase()}
            </span>
            <span className="rounded-full bg-navy-100 px-2.5 py-1 text-[11.5px] font-semibold text-navy-700">
              {plan?.nombre ?? empresaActiva.plan}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/empresa/editar')}
          className="rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy-700"
        >
          Editar empresa
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <Card as="section" padding="lg" aria-labelledby="perfil-completo" className="flex items-center gap-5">
          <ProgressRing valor={perfil.fraccion} etiqueta={`${Math.round(perfil.fraccion * 100)} %`} detalle="completo" tamano="md" tono="neutro" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5"><h2 id="perfil-completo" className="text-[16px] font-semibold text-ink-900">Perfil de la empresa</h2><AyudaInfo tema="Perfil de la empresa" texto={AYUDA_EMPRESA.completitud} /></div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
              {perfil.pendientes.length === 0
                ? 'Todos los datos están completos.'
                : `Faltan datos en: ${perfil.pendientes.join(', ')}.`}
            </p>
            {perfil.pendientes.length > 0 && (
              <button type="button" onClick={() => navigate('/app/empresa/editar')} className="mt-2 min-h-9 text-[13px] font-semibold text-navy-600 underline">
                Completar perfil
              </button>
            )}
          </div>
        </Card>
        <Card as="section" padding="lg" aria-labelledby="plan-resumen" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-1.5"><h2 id="plan-resumen" className="text-[16px] font-semibold text-ink-900">{plan?.nombre ?? empresaActiva.plan}</h2><AyudaInfo tema="Uso del plan" texto={AYUDA_EMPRESA.planEmpresas} /></div>
            <button type="button" onClick={() => navigate('/app/plan')} className="min-h-9 text-[13px] font-semibold text-navy-600">
              Ver plan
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

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Card>
          <p className="text-[12.5px] font-semibold text-ink-500">Régimen tributario</p>
          <p className="mt-2 text-[15px] font-semibold leading-snug">{empresaActiva.fiscal.regimenTributario}</p>
          <p className="mt-1.5 text-[12.5px] text-ink-500">
            Obligado a contabilidad: {empresaActiva.fiscal.obligadoContabilidad}
          </p>
        </Card>
        <Card>
          <p className="text-[12.5px] font-semibold text-ink-500">Actividad económica</p>
          <p className="mt-2 text-[15px] font-semibold leading-snug">{empresaActiva.fiscal.actividadEconomica}</p>
          <p className="mt-1.5 text-[12.5px] text-ink-500">
            Agente de retención: {empresaActiva.fiscal.agenteRetencion}
          </p>
        </Card>
        <Card>
          <p className="text-[12.5px] font-semibold text-ink-500">Representante legal</p>
          <p className="mt-2 text-[15px] font-semibold leading-snug">{empresaActiva.representante.nombre}</p>
          <p className="mt-1.5 text-[12.5px] text-ink-500">Cédula: {empresaActiva.representante.cedula}</p>
        </Card>
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex flex-wrap gap-1.5 border-b border-line/70 bg-surface p-3.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              aria-pressed={tab === t.key}
              className={`min-h-9.5 rounded-md border px-3.5 text-[13px] font-semibold ${
                tab === t.key ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <dl className="grid grid-cols-1 gap-3.5 p-4.5 sm:grid-cols-2">
          {campos.map((c) => (
            <div key={c.label} className="min-w-0">
              <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">{c.label}</dt>
              <dd className="mt-1.5 break-words text-sm leading-relaxed text-ink-900">{c.valor}</dd>
            </div>
          ))}
        </dl>
      </section>
    </section>
  )
}
