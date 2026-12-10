import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { usePortalData } from '@/portal/PortalDataContext'
import {
  ApiRequestError,
  getCompanyOnboardingCatalogs,
  updateOwnedCompany,
  type CompanyOnboardingCatalogs,
  type CompanyPatchRequest,
} from '@/api/public'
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
import { FieldError } from '@/portal/components/FieldError'
import { fechaActualEcuadorIso } from './registrar/wizard'
import { SelectorAnioVentas } from './SelectorAnioVentas'
import type { Empresa } from '@/portal/types'

type EmpresaEditForm = {
  nombre: string
  general: Empresa['general'] & { ventasAnuales: string; periodoVentasAnuales: string }
  contacto: Empresa['contacto']
  representante: Empresa['representante']
  ubicacion: Empresa['ubicacion']
  fiscal: Empresa['fiscal']
  estructuraId: string
  actividadId: string
}

const ID_CAMPO_ERROR: Record<string, string> = {
  razonSocial: 'edit-razon-social', nombre: 'edit-nombre-comercial',
  fechaConstitucion: 'edit-fecha-constitucion', numeroEmpleados: 'edit-num-empleados',
  ventasAnuales: 'edit-ventas-anuales', periodoVentasAnuales: 'edit-periodo-ventas',
  correo: 'edit-correo', telefono: 'edit-telefono', representanteCedula: 'edit-rep-cedula',
}

function codigoRegimen(value: string): string {
  if (value.includes('RIMPE Emprendedor')) return 'RIMPE_EMPRENDEDOR'
  if (value.includes('RIMPE Negocio Popular')) return 'RIMPE_NEGOCIO_POPULAR'
  return 'GENERAL'
}

function changed(before: string | null | undefined, after: string | null | undefined): boolean {
  return (before ?? '').trim() !== (after ?? '').trim()
}

function prepararCambios(empresa: Empresa, form: EmpresaEditForm, now = new Date()) {
  const values: Partial<Omit<CompanyPatchRequest, 'confirmar_datos_sensibles'>> = {}
  const errors: Record<string, string> = {}
  let sensitive = false
  const put = <K extends keyof typeof values>(key: K, value: (typeof values)[K], esSensible = false) => {
    values[key] = value
    sensitive ||= esSensible
  }
  if (changed(empresa.general.razonSocial, form.general.razonSocial)) {
    if (!form.general.razonSocial.trim()) errors.razonSocial = 'La razón social es obligatoria.'
    else put('razon_social', form.general.razonSocial.trim())
  }
  if (changed(empresa.nombre, form.nombre)) {
    if (!form.nombre.trim()) errors.nombre = 'El nombre comercial es obligatorio.'
    else put('nombre_comercial', form.nombre.trim())
  }
  if (changed(empresa.estructuraSocietariaId, form.estructuraId)) {
    put('estructura_societaria_id', form.estructuraId, true)
  }
  if (changed(empresa.regimenTributarioCodigo ?? codigoRegimen(empresa.fiscal.regimenTributario), codigoRegimen(form.fiscal.regimenTributario))) {
    put('regimen_tributario', codigoRegimen(form.fiscal.regimenTributario), true)
  }
  if (changed(empresa.actividadEconomicaId, form.actividadId)) {
    put('actividad_economica_id', form.actividadId, true)
  }
  if (changed(empresa.general.fechaConstitucion, form.general.fechaConstitucion)) {
    if (!form.general.fechaConstitucion) errors.fechaConstitucion = 'La fecha de constitución es obligatoria.'
    else if (form.general.fechaConstitucion > fechaActualEcuadorIso(now)) {
      errors.fechaConstitucion = 'La fecha de constitución no puede ser futura en Ecuador.'
    } else put('fecha_constitucion', form.general.fechaConstitucion, true)
  }
  if (changed(empresa.general.numeroEmpleados, form.general.numeroEmpleados)) {
    const count = form.general.numeroEmpleados.trim()
    if (!/^\d+$/.test(count) || Number(count) > 10_000_000) {
      errors.numeroEmpleados = 'Ingresa un número entero de empleados igual o mayor a cero.'
    } else put('numero_empleados', Number(count), true)
  }
  const previousSales = empresa.general.ventasAnuales ?? empresa.clasificacionTamano?.ventasAnuales ?? ''
  const previousSalesYear = empresa.general.periodoVentasAnuales
    ?? (empresa.clasificacionTamano?.periodoVentasAnuales == null ? '' : String(empresa.clasificacionTamano.periodoVentasAnuales))
  if (changed(previousSales, form.general.ventasAnuales) || changed(previousSalesYear, form.general.periodoVentasAnuales)) {
    const sales = form.general.ventasAnuales.trim().replace(',', '.')
    const year = form.general.periodoVentasAnuales.trim()
    if (sales && (!/^\d{1,12}(?:\.\d{1,2})?$/.test(sales) || !Number.isFinite(Number(sales)))) {
      errors.ventasAnuales = 'Ingresa las ventas con hasta dos decimales, sin separador de miles.'
    }
    if (sales && !year) errors.periodoVentasAnuales = 'Indica el año al que corresponden las ventas.'
    if (!sales && year) errors.ventasAnuales = 'Ingresa las ventas del año indicado o deja ambos campos vacíos.'
    if (year && (!/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > Number(fechaActualEcuadorIso(now).slice(0, 4)))) {
      errors.periodoVentasAnuales = 'Elige un año entre 2000 y el año actual de Ecuador.'
    }
    if (!errors.ventasAnuales && !errors.periodoVentasAnuales) {
      put('ventas_anuales', sales ? Number(sales) : null, true)
      put('periodo_ventas_anuales', year ? Number(year) : null, true)
    }
  }
  const oldAccounting = empresa.fiscal.obligadoContabilidad === 'Sí'
  const newAccounting = form.fiscal.obligadoContabilidad === 'Sí'
  if (oldAccounting !== newAccounting) put('lleva_contabilidad', newAccounting, true)
  const oldWithholding = empresa.fiscal.agenteRetencion === 'Sí'
  const newWithholding = form.fiscal.agenteRetencion === 'Sí'
  if (oldWithholding !== newWithholding) put('agente_retencion', newWithholding, true)
  if (changed(empresa.contacto.correo, form.contacto.correo)) {
    const email = form.contacto.correo.trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.correo = 'Ingresa un correo electrónico válido.'
    else put('correo_empresarial', email || null)
  }
  if (changed(empresa.contacto.telefono, form.contacto.telefono)) {
    const phone = form.contacto.telefono.trim()
    if (!phone) errors.telefono = 'El teléfono es obligatorio.'
    else put('telefono_empresarial', phone)
  }
  if (changed(empresa.contacto.sitioWeb, form.contacto.sitioWeb)) put('sitio_web', form.contacto.sitioWeb.trim() || null)
  if (changed(empresa.representante.nombre, form.representante.nombre)
    || changed(empresa.representante.cedula, form.representante.cedula)) {
    if (!form.representante.nombre.trim()) errors.representanteNombre = 'El nombre del representante es obligatorio.'
    else if (!/^\d{10}$/.test(form.representante.cedula.trim())) {
      errors.representanteCedula = 'Ingresa los 10 dígitos de la cédula, sin espacios ni guiones.'
    } else {
      put('representante', {
        nombre: form.representante.nombre.trim(), cedula: form.representante.cedula.trim(),
      }, true)
    }
  }
  if (changed(empresa.ubicacion.provincia, form.ubicacion.provincia)) put('provincia', form.ubicacion.provincia.trim())
  if (changed(empresa.ubicacion.ciudad, form.ubicacion.ciudad)) put('ciudad', form.ubicacion.ciudad.trim())
  if (changed(empresa.ubicacion.direccion, form.ubicacion.direccion)) put('direccion', form.ubicacion.direccion.trim())
  const payload = { ...values, confirmar_datos_sensibles: sensitive } as CompanyPatchRequest
  return { payload, errors, sensitive, hasChanges: Object.keys(values).length > 0 }
}

/** EMP-02/EMP-03: al cambiar de empresa se vuelve a montar; no queda estado de la anterior. */
export function EmpresaEditarScreen() {
  const { empresaActiva } = usePortalData()
  return <EmpresaEditarScreenForCompany key={empresaActiva.id} />
}

function EmpresaEditarScreenForCompany() {
  const navigate = useNavigate()
  const { empresaActiva, updateEmpresa, serverOwnedCompanyIds } = usePortalData()
  const [nombre, setNombre] = useState(empresaActiva.nombre)
  const [general, setGeneral] = useState({
    ...empresaActiva.general,
    ventasAnuales: empresaActiva.general.ventasAnuales ?? empresaActiva.clasificacionTamano?.ventasAnuales ?? '',
    periodoVentasAnuales: empresaActiva.general.periodoVentasAnuales
      ?? (empresaActiva.clasificacionTamano?.periodoVentasAnuales == null
        ? '' : String(empresaActiva.clasificacionTamano.periodoVentasAnuales)),
  })
  const [contacto, setContacto] = useState(empresaActiva.contacto)
  const [representante, setRepresentante] = useState(empresaActiva.representante)
  const [ubicacion, setUbicacion] = useState(empresaActiva.ubicacion)
  const [fiscal, setFiscal] = useState(() => ({
    ...empresaActiva.fiscal,
    obligadoContabilidad: empresaActiva.general.tipoContribuyente === 'Persona Jurídica'
      ? 'Sí' as const : empresaActiva.fiscal.obligadoContabilidad,
  }))
  const [sensiblesTocados, setSensiblesTocados] = useState(false)
  const [sensiblesConfirmados, setSensiblesConfirmados] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [catalogs, setCatalogs] = useState<CompanyOnboardingCatalogs | null>(null)
  const [estructuraSocietariaId, setEstructuraSocietariaId] = useState(empresaActiva.estructuraSocietariaId ?? '')
  const estructuras = catalogs?.estructuras_societarias ?? []

  useEffect(() => {
    getCompanyOnboardingCatalogs()
      .then((value) => setCatalogs(value))
      .catch((cause: unknown) => setErrorGuardar(cause instanceof Error ? cause.message : 'No pudimos cargar estructuras.'))
  }, [])

  useEffect(() => {
    const key = Object.keys(errores).find((field) => ID_CAMPO_ERROR[field])
    if (key) document.getElementById(ID_CAMPO_ERROR[key]!)?.focus()
  }, [errores])

  const updateFiscal = (patch: Partial<typeof fiscal>) => {
    setFiscal((f) => ({ ...f, ...patch }))
    setSensiblesTocados(true)
  }

  const tipoPersona = general.tipoContribuyente === 'Persona Natural' ? 'NATURAL' : 'JURIDICA'
  const regimenesDisponibles = catalogs?.regimenes_tributarios.filter((regimen) =>
    catalogs.tipos_contribuyente.some((type) => {
      // Mismo mapeo que el backend: los tipos RIMPE dan su propio régimen; el resto (p. ej.
      // SOCIEDAD_GENERAL) usa el régimen del tipo, que es GENERAL.
      const code = type.codigo === 'RIMPE_EMPRENDEDOR_SOCIEDAD' ? 'RIMPE_EMPRENDEDOR'
        : type.regimen_tributario === 'RIMPE' ? type.codigo : type.regimen_tributario
      return type.tipo_persona === tipoPersona && code === regimen.codigo
    }),
  ) ?? REGIMEN_TRIBUTARIO_OPTIONS.map((nombre) => ({
    codigo: nombre.includes('RIMPE Emprendedor') ? 'RIMPE_EMPRENDEDOR'
      : nombre.includes('RIMPE Negocio Popular') ? 'RIMPE_NEGOCIO_POPULAR' : 'GENERAL',
    nombre,
  })).filter((regimen) => tipoPersona !== 'JURIDICA' || regimen.codigo !== 'RIMPE_NEGOCIO_POPULAR')

  const handleGuardar = async () => {
    const form: EmpresaEditForm = {
      nombre, general, contacto, representante, ubicacion, fiscal,
      estructuraId: estructuraSocietariaId,
      actividadId: catalogs?.actividades_economicas.find((option) =>
        fiscal.actividadEconomica.startsWith(option.codigo),
      )?.id ?? empresaActiva.actividadEconomicaId ?? '',
    }
    const result = prepararCambios(empresaActiva, form)
    setErrores(result.errors)
    setSensiblesTocados(result.sensitive)
    if (Object.keys(result.errors).length > 0) {
      setErrorGuardar('Revisa los campos señalados antes de guardar.')
      return
    }
    if (result.sensitive && !sensiblesConfirmados) {
      setErrorGuardar('Confirma el cambio de datos sensibles antes de guardar.')
      return
    }
    setErrorGuardar('')
    setGuardando(true)
    try {
      let saved: Awaited<ReturnType<typeof updateOwnedCompany>> | undefined
      if (serverOwnedCompanyIds.has(empresaActiva.id) && result.hasChanges) {
        saved = await updateOwnedCompany(empresaActiva.id, result.payload)
      }
      const tamano = saved?.tamano_empresa
      const source = saved?.fuente_clasificacion_tamano
      const clasificacionTamano = tamano && source
        ? {
            tamano: tamano as NonNullable<Empresa['clasificacionTamano']>['tamano'],
            fuente: source as NonNullable<Empresa['clasificacionTamano']>['fuente'],
            periodoVentasAnuales: saved?.periodo_ventas_anuales ?? null,
            ventasAnuales: saved?.ventas_anuales == null ? null : String(saved.ventas_anuales),
          }
        : empresaActiva.clasificacionTamano
      updateEmpresa(empresaActiva.id, {
        nombre,
        general: {
          ...general,
          ventasAnuales: saved?.ventas_anuales == null ? general.ventasAnuales : String(saved.ventas_anuales),
          periodoVentasAnuales: saved?.periodo_ventas_anuales == null
            ? general.periodoVentasAnuales : String(saved.periodo_ventas_anuales),
        },
        contacto, representante, ubicacion, fiscal,
        estructuraSocietariaId: estructuraSocietariaId || empresaActiva.estructuraSocietariaId,
        actividadEconomicaId: form.actividadId || empresaActiva.actividadEconomicaId,
        regimenTributarioCodigo: codigoRegimen(fiscal.regimenTributario),
        clasificacionTamano,
      })
      navigate('/app/empresa')
    } catch (cause) {
      if (cause instanceof ApiRequestError) {
        const map: Record<string, string> = {
          correo_empresarial: 'correo', fecha_constitucion: 'fechaConstitucion',
          numero_empleados: 'numeroEmpleados', ventas_anuales: 'ventasAnuales',
          periodo_ventas_anuales: 'periodoVentasAnuales',
          'representante.cedula': 'representanteCedula',
        }
        const field = Object.keys(cause.fieldErrors).find((key) => map[key])
        if (field) {
          const key = map[field]!
          const detail = field === 'correo_empresarial'
            ? 'Ingresa un correo electrónico válido.'
            : cause.fieldErrors[field]?.[0] ?? cause.message
          setErrores({ [key]: detail })
          setErrorGuardar(`${key === 'correo' ? 'Correo' : 'Revisa los campos señalados'}: ${detail}`)
          return
        }
      }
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
            <FieldError message={errores.nombre} />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-razon-social">Razón social</Label><AyudaInfo tema="Razón social" texto={AYUDA_EMPRESA.razonSocial} /></div>
            <Input
              id="edit-razon-social"
              value={general.razonSocial}
              onChange={(e) => setGeneral((g) => ({ ...g, razonSocial: e.target.value }))}
              className="mt-1.5"
            />
            <FieldError message={errores.razonSocial} />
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
                if (personType === 'JURIDICA') {
                  setFiscal((current) => ({
                    ...current,
                    regimenTributario: current.regimenTributario.includes('Negocio Popular')
                      ? catalogs?.regimenes_tributarios.find((regime) => regime.codigo === 'GENERAL')?.nombre ?? 'Régimen General'
                      : current.regimenTributario,
                    obligadoContabilidad: 'Sí',
                  }))
                }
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
                if (chosen.tipo_persona === 'JURIDICA') {
                  setFiscal((current) => ({
                    ...current,
                    regimenTributario: current.regimenTributario.includes('Negocio Popular')
                      ? catalogs?.regimenes_tributarios.find((regime) => regime.codigo === 'GENERAL')?.nombre ?? 'Régimen General'
                      : current.regimenTributario,
                    obligadoContabilidad: 'Sí',
                  }))
                }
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
              type="date"
              max={fechaActualEcuadorIso()}
              value={general.fechaConstitucion}
              onChange={(e) => {
                setSensiblesTocados(true)
                setGeneral((g) => ({ ...g, fechaConstitucion: e.target.value }))
              }}
              className="mt-1.5"
            />
            <FieldError message={errores.fechaConstitucion} />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-num-empleados">Número de empleados</Label><AyudaInfo tema="Número de empleados" texto={AYUDA_EMPRESA.numeroEmpleados} /></div>
            <Input
              id="edit-num-empleados"
              type="number"
              min="0"
              max="10000000"
              step="1"
              value={general.numeroEmpleados}
              onChange={(e) => {
                setSensiblesTocados(true)
                setGeneral((g) => ({ ...g, numeroEmpleados: e.target.value }))
              }}
              className="mt-1.5"
            />
            <FieldError message={errores.numeroEmpleados} />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-ventas-anuales">Ventas del último ejercicio (opcional)</Label><AyudaInfo tema="Ventas anuales" texto={AYUDA_EMPRESA.ventasAnuales} /></div>
            <Input
              id="edit-ventas-anuales"
              type="number"
              min="0"
              max="999999999999.99"
              step="0.01"
              value={general.ventasAnuales}
              onChange={(e) => {
                setSensiblesTocados(true)
                setGeneral((g) => ({ ...g, ventasAnuales: e.target.value }))
                setErrores({})
              }}
              className="mt-1.5"
            />
            <FieldError message={errores.ventasAnuales} />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-periodo-ventas">Año de esas ventas</Label><AyudaInfo tema="Año de las ventas" texto={AYUDA_EMPRESA.periodoVentasAnuales} /></div>
            <SelectorAnioVentas
              id="edit-periodo-ventas"
              value={general.periodoVentasAnuales}
              onChange={(anio) => {
                setSensiblesTocados(true)
                setGeneral((g) => ({ ...g, periodoVentasAnuales: anio }))
                setErrores({})
              }}
              className="mt-1.5"
            />
            <FieldError message={errores.periodoVentasAnuales} />
            <p className="mt-1.5 text-xs text-ink-600">Si no registras ventas o declaras cero, el tamaño se estima con el personal registrado.</p>
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-correo">Correo</Label><AyudaInfo tema="Correo" texto={AYUDA_EMPRESA.correo} /></div>
            <Input
              id="edit-correo"
              type="email"
              value={contacto.correo}
              onChange={(e) => {
                setContacto((c) => ({ ...c, correo: e.target.value }))
                setErrores({})
              }}
              className="mt-1.5"
            />
            <FieldError message={errores.correo} />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-telefono">Teléfono</Label><AyudaInfo tema="Teléfono" texto={AYUDA_EMPRESA.telefono} /></div>
            <Input
              id="edit-telefono"
              value={contacto.telefono}
              onChange={(e) => setContacto((c) => ({ ...c, telefono: e.target.value }))}
              className="mt-1.5"
            />
            <FieldError message={errores.telefono} />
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
            <FieldError message={errores.representanteCedula} />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-provincia">Provincia</Label><AyudaInfo tema="Provincia" texto={AYUDA_EMPRESA.provincia} /></div>
            <Select value={ubicacion.provincia} onValueChange={(v) => setUbicacion((u) => ({ ...u, provincia: v }))}>
              <SelectTrigger id="edit-provincia" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(catalogs?.provincias ?? PROVINCIA_OPTIONS).map((o) => (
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
        <p role="note" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/25 dark:text-amber-100">
          SAFE no consulta si tu RUC está vigente ni confirma qué régimen te corresponde. Revisa el dato que consta en el SRI y valida con tu contador si cambian tu actividad o tus ingresos.
        </p>
        {sensiblesTocados && (
          <p role="status" className="mt-3.5 rounded-lg bg-amber-soft px-3.5 py-2.5 text-[13px] font-semibold text-amber-deep">
            Cambiaste datos fiscales. Al guardar, se recalcularán las obligaciones y el diagnóstico de esta empresa.
          </p>
        )}
        {sensiblesTocados && (
          <label className="mt-3 flex items-start gap-2.5 text-[13px] text-ink-800">
            <Checkbox
              checked={sensiblesConfirmados}
              onCheckedChange={(value) => setSensiblesConfirmados(value === true)}
              aria-label="Confirmo el cambio de datos sensibles"
              className="mt-0.5"
            />
            <span>Confirmo que estos datos son correctos y que se recalcularán las obligaciones y el diagnóstico.</span>
          </label>
        )}
        <div className="mt-3.5 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="edit-regimen">Régimen tributario</Label><AyudaInfo tema="Régimen tributario" texto={AYUDA_EMPRESA.regimenTributario} /></div>
            <Select value={fiscal.regimenTributario} onValueChange={(v) => updateFiscal({ regimenTributario: v })}>
              <SelectTrigger id="edit-regimen" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {regimenesDisponibles.map((option) => (
                  <SelectItem key={option.codigo} value={option.nombre}>
                    {option.nombre}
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
                {(catalogs?.actividades_economicas.map((option) => `${option.codigo} - ${option.nombre}`)
                  ?? ACTIVIDAD_ECONOMICA_OPTIONS).map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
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
                  disabled={tipoPersona === 'JURIDICA' && o === 'No'}
                  onClick={() => updateFiscal({ obligadoContabilidad: o })}
                  aria-pressed={fiscal.obligadoContabilidad === o}
                  className={`min-h-11 min-w-[74px] rounded-lg border text-sm font-semibold ${
                    tipoPersona === 'JURIDICA' && o === 'No'
                      ? 'cursor-not-allowed border-line bg-surface text-ink-400'
                      : fiscal.obligadoContabilidad === o
                      ? 'border-navy-600 bg-navy-600 text-white'
                      : 'border-line bg-card text-ink-700'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
          {tipoPersona === 'JURIDICA' ? <p className="text-xs text-ink-600">Para una sociedad, llevar contabilidad es obligatorio.</p> : null}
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
