import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { usePortalData } from '@/portal/PortalDataContext'
import { getCompanyOnboardingCatalogs, updateOwnedCompany, type CompanyOnboardingCatalogs } from '@/api/public'
import {
  ACTIVIDAD_ECONOMICA_OPTIONS,
  PROVINCIA_OPTIONS,
  REGIMEN_TRIBUTARIO_OPTIONS,
  SI_NO_OPTIONS,
  TIPO_CONTRIBUYENTE_OPTIONS,
} from './empresa-form-options'
import { Card } from '@/portal/components/Card'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_EMPRESA } from './ayudas-campos'

export function EmpresaEditarScreen() {
  const navigate = useNavigate()
  const { empresaActiva, updateEmpresa, serverOwnedCompanyIds } = usePortalData()
  const [nombre, setNombre] = useState(empresaActiva.nombre)
  const [general, setGeneral] = useState(empresaActiva.general)
  const [contacto, setContacto] = useState(empresaActiva.contacto)
  const [representante, setRepresentante] = useState(empresaActiva.representante)
  const [ubicacion, setUbicacion] = useState(empresaActiva.ubicacion)
  const [fiscal, setFiscal] = useState(empresaActiva.fiscal)
  const [sensiblesTocados, setSensiblesTocados] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState('')
  const [estructuras, setEstructuras] = useState<CompanyOnboardingCatalogs['estructuras_societarias']>([])
  const [estructuraSocietariaId, setEstructuraSocietariaId] = useState(empresaActiva.estructuraSocietariaId ?? '')

  useEffect(() => {
    getCompanyOnboardingCatalogs()
      .then((catalogs) => setEstructuras(catalogs.estructuras_societarias))
      .catch((cause: unknown) => setErrorGuardar(cause instanceof Error ? cause.message : 'No pudimos cargar estructuras.'))
  }, [])

  const updateFiscal = (patch: Partial<typeof fiscal>) => {
    setFiscal((f) => ({ ...f, ...patch }))
    setSensiblesTocados(true)
  }

  const handleGuardar = async () => {
    setGuardando(true)
    setErrorGuardar('')
    try {
      if (serverOwnedCompanyIds.has(empresaActiva.id)) {
        if (general.tipoContribuyente !== empresaActiva.general.tipoContribuyente) {
          throw new Error('Para cambiar el tipo de persona, actualiza primero la estructura societaria.')
        }
        const catalogs = await getCompanyOnboardingCatalogs()
        const activity = catalogs.actividades_economicas.find((option) =>
          fiscal.actividadEconomica.startsWith(option.codigo),
        )
        if (!activity) throw new Error('Selecciona una actividad económica disponible.')
        const regime = fiscal.regimenTributario.includes('RIMPE Emprendedor')
          ? 'RIMPE_EMPRENDEDOR'
          : fiscal.regimenTributario.includes('RIMPE Negocio Popular')
            ? 'RIMPE_NEGOCIO_POPULAR'
            : 'GENERAL'
        await updateOwnedCompany(empresaActiva.id, {
          razon_social: general.razonSocial,
          nombre_comercial: nombre,
          actividad_economica_id: activity.id,
          estructura_societaria_id: estructuraSocietariaId,
          regimen_tributario: regime,
          fecha_constitucion: general.fechaConstitucion,
          numero_empleados: Number(general.numeroEmpleados),
          lleva_contabilidad: fiscal.obligadoContabilidad === 'Sí',
          agente_retencion: fiscal.agenteRetencion === 'Sí',
          correo_empresarial: contacto.correo,
          telefono_empresarial: contacto.telefono,
          sitio_web: contacto.sitioWeb || null,
          representante,
          provincia: ubicacion.provincia,
          ciudad: ubicacion.ciudad,
          direccion: ubicacion.direccion,
          confirmar_datos_sensibles: sensiblesTocados,
        })
      }
      updateEmpresa(empresaActiva.id, { nombre, general, contacto, representante, ubicacion, fiscal })
      navigate('/app/empresa')
    } catch (cause) {
      setErrorGuardar(cause instanceof Error ? cause.message : 'No pudimos guardar los cambios.')
    } finally {
      setGuardando(false)
    }
  }

  const handleCancelar = () => {
    navigate('/app/empresa')
  }

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">Editar empresa</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Los campos sensibles cambian el cálculo de obligaciones e indicadores y requieren confirmación.
        </p>
      </div>

      <Card as="section" className="p-5">
        <h2 className="text-[17px] font-semibold">Datos generales</h2>
        <div className="mt-3.5 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-nombre-comercial">Nombre comercial</Label><AyudaInfo tema="Nombre comercial" texto={AYUDA_EMPRESA.nombreComercial} /></div>
            <Input id="edit-nombre-comercial" value={nombre} onChange={(e) => setNombre(e.target.value)} className="mt-1.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-razon-social">Razón social</Label><AyudaInfo tema="Razón social" texto={AYUDA_EMPRESA.razonSocial} /></div>
            <Input
              id="edit-razon-social"
              value={general.razonSocial}
              onChange={(e) => setGeneral((g) => ({ ...g, razonSocial: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-tipo-contribuyente">Tipo de contribuyente</Label><AyudaInfo tema="Tipo de contribuyente" texto={AYUDA_EMPRESA.tipoContribuyente} /></div>
            <Select
              value={general.tipoContribuyente}
              onValueChange={(v) => {
                setSensiblesTocados(true)
                const personType = v === 'Persona Natural' ? 'NATURAL' : 'JURIDICA'
                const nextStructure = estructuras.find((structure) => structure.tipo_persona === personType)
                if (nextStructure) setEstructuraSocietariaId(nextStructure.id)
                setGeneral((g) => ({ ...g, tipoContribuyente: v as typeof g.tipoContribuyente }))
              }}
            >
              <SelectTrigger id="edit-tipo-contribuyente" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIPO_CONTRIBUYENTE_OPTIONS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-estructura-societaria">Estructura societaria</Label><AyudaInfo tema="Estructura societaria" texto={AYUDA_EMPRESA.estructuraSocietaria} /></div>
            <Select
              value={estructuraSocietariaId}
              onValueChange={(value) => {
                const chosen = estructuras.find((structure) => structure.id === value)
                if (!chosen) return
                setSensiblesTocados(true)
                setEstructuraSocietariaId(value)
                setGeneral((current) => ({
                  ...current,
                  tipoContribuyente: chosen.tipo_persona === 'NATURAL' ? 'Persona Natural' : 'Persona Jurídica',
                }))
              }}
            >
              <SelectTrigger id="edit-estructura-societaria" className="mt-1.5">
                <SelectValue placeholder="Selecciona una estructura" />
              </SelectTrigger>
              <SelectContent>
                {estructuras
                  .filter((option) => option.tipo_persona === (general.tipoContribuyente === 'Persona Natural' ? 'NATURAL' : 'JURIDICA'))
                  .map((option) => <SelectItem key={option.id} value={option.id}>{option.nombre}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-fecha-constitucion">Fecha de constitución</Label><AyudaInfo tema="Fecha de constitución" texto={AYUDA_EMPRESA.fechaConstitucion} /></div>
            <Input
              id="edit-fecha-constitucion"
              value={general.fechaConstitucion}
              onChange={(e) => {
                setSensiblesTocados(true)
                setGeneral((g) => ({ ...g, fechaConstitucion: e.target.value }))
              }}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-num-empleados">Número de empleados</Label><AyudaInfo tema="Número de empleados" texto={AYUDA_EMPRESA.numeroEmpleados} /></div>
            <Input
              id="edit-num-empleados"
              type="number"
              min="0"
              value={general.numeroEmpleados}
              onChange={(e) => {
                setSensiblesTocados(true)
                setGeneral((g) => ({ ...g, numeroEmpleados: e.target.value }))
              }}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-correo">Correo</Label><AyudaInfo tema="Correo" texto={AYUDA_EMPRESA.correo} /></div>
            <Input
              id="edit-correo"
              type="email"
              value={contacto.correo}
              onChange={(e) => setContacto((c) => ({ ...c, correo: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-telefono">Teléfono</Label><AyudaInfo tema="Teléfono" texto={AYUDA_EMPRESA.telefono} /></div>
            <Input
              id="edit-telefono"
              value={contacto.telefono}
              onChange={(e) => setContacto((c) => ({ ...c, telefono: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-sitio-web">Sitio web</Label><AyudaInfo tema="Sitio web" texto={AYUDA_EMPRESA.sitioWeb} /></div>
            <Input
              id="edit-sitio-web"
              value={contacto.sitioWeb}
              onChange={(e) => setContacto((c) => ({ ...c, sitioWeb: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-rep-nombre">Representante legal</Label><AyudaInfo tema="Representante legal" texto={AYUDA_EMPRESA.representanteLegal} /></div>
            <Input
              id="edit-rep-nombre"
              value={representante.nombre}
              onChange={(e) => {
                setSensiblesTocados(true)
                setRepresentante((r) => ({ ...r, nombre: e.target.value }))
              }}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-rep-cedula">Cédula del representante</Label><AyudaInfo tema="Cédula del representante" texto={AYUDA_EMPRESA.cedulaRepresentante} /></div>
            <Input
              id="edit-rep-cedula"
              value={representante.cedula}
              onChange={(e) => {
                setSensiblesTocados(true)
                setRepresentante((r) => ({ ...r, cedula: e.target.value }))
              }}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-provincia">Provincia</Label><AyudaInfo tema="Provincia" texto={AYUDA_EMPRESA.provincia} /></div>
            <Select value={ubicacion.provincia} onValueChange={(v) => setUbicacion((u) => ({ ...u, provincia: v }))}>
              <SelectTrigger id="edit-provincia" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROVINCIA_OPTIONS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-ciudad">Ciudad</Label><AyudaInfo tema="Ciudad" texto={AYUDA_EMPRESA.ciudad} /></div>
            <Input
              id="edit-ciudad"
              value={ubicacion.ciudad}
              onChange={(e) => setUbicacion((u) => ({ ...u, ciudad: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div className="sm:col-span-2">
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-direccion">Dirección</Label><AyudaInfo tema="Dirección" texto={AYUDA_EMPRESA.direccion} /></div>
            <Input
              id="edit-direccion"
              value={ubicacion.direccion}
              onChange={(e) => setUbicacion((u) => ({ ...u, direccion: e.target.value }))}
              className="mt-1.5"
            />
          </div>
        </div>
      </Card>

      <section className="rounded-xl border border-amber-brand bg-card p-5">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-[18px] w-[18px] text-amber-deep" aria-hidden="true" />
          <h2 className="text-[17px] font-semibold">Datos sensibles</h2>
        </div>
        <p className="mt-2 text-sm text-ink-700">
          Cambiarlos regenera obligaciones aplicables y recalcula el diagnóstico. Se confirma antes de guardar.
        </p>
        {sensiblesTocados && (
          <p role="status" className="mt-3.5 rounded-lg bg-amber-soft px-3.5 py-2.5 text-[13px] font-semibold text-amber-deep">
            Cambiaste datos fiscales. Al guardar, se recalcularán las obligaciones y el diagnóstico de esta empresa.
          </p>
        )}
        <div className="mt-3.5 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-regimen">Régimen tributario</Label><AyudaInfo tema="Régimen tributario" texto={AYUDA_EMPRESA.regimenTributario} /></div>
            <Select value={fiscal.regimenTributario} onValueChange={(v) => updateFiscal({ regimenTributario: v })}>
              <SelectTrigger id="edit-regimen" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REGIMEN_TRIBUTARIO_OPTIONS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-actividad">Actividad económica</Label><AyudaInfo tema="Actividad económica" texto={AYUDA_EMPRESA.actividadEconomica} /></div>
            <Select value={fiscal.actividadEconomica} onValueChange={(v) => updateFiscal({ actividadEconomica: v })}>
              <SelectTrigger id="edit-actividad" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTIVIDAD_ECONOMICA_OPTIONS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mt-4.5 flex flex-wrap gap-6">
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink-900">Obligado a llevar contabilidad <AyudaInfo tema="Obligado a llevar contabilidad" texto={AYUDA_EMPRESA.obligadoContabilidad} /></span>
            <div className="flex gap-2">
              {SI_NO_OPTIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => updateFiscal({ obligadoContabilidad: o })}
                  aria-pressed={fiscal.obligadoContabilidad === o}
                  className={`min-h-11 min-w-[74px] rounded-lg border text-sm font-semibold ${
                    fiscal.obligadoContabilidad === o
                      ? 'border-navy-600 bg-navy-600 text-white'
                      : 'border-line bg-card text-ink-700'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink-900">Agente de retención <AyudaInfo tema="Agente de retención" texto={AYUDA_EMPRESA.agenteRetencion} /></span>
            <div className="flex gap-2">
              {SI_NO_OPTIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => updateFiscal({ agenteRetencion: o })}
                  aria-pressed={fiscal.agenteRetencion === o}
                  className={`min-h-11 min-w-[74px] rounded-lg border text-sm font-semibold ${
                    fiscal.agenteRetencion === o
                      ? 'border-navy-600 bg-navy-600 text-white'
                      : 'border-line bg-card text-ink-700'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4.5">
        <h2 className="text-[15px] font-semibold text-ink-700">No editables</h2>
        <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 font-mono text-[11.5px] text-ink-500">RUC <AyudaInfo tema="RUC" texto={AYUDA_EMPRESA.ruc} /></dt>
            <dd className="mt-1 text-[13.5px]">{empresaActiva.ruc}</dd>
          </div>
          <div>
            <dt className="font-mono text-[11.5px] text-ink-500">Fecha de registro en SAFE</dt>
            <dd className="mt-1 text-[13.5px]">{empresaActiva.meta.fechaRegistroSafe}</dd>
          </div>
          <div>
            <dt className="font-mono text-[11.5px] text-ink-500">Plan</dt>
            <dd className="mt-1 text-[13.5px]">{empresaActiva.plan}</dd>
          </div>
        </dl>
      </section>

      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2.5 border-t border-line bg-background py-3.5">
        {errorGuardar && <p role="alert" className="mr-auto self-center text-sm text-danger">{errorGuardar}</p>}
        <button
          type="button"
          onClick={handleCancelar}
          className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void handleGuardar()}
          disabled={guardando}
          className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white"
        >
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </section>
  )
}
