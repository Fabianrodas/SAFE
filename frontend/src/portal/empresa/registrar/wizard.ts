import type { Empresa } from '@/portal/types'

export type WizardStep = 1 | 2 | 3 | 4

type GeneralDraft = Omit<Empresa['general'], 'ventasAnuales' | 'periodoVentasAnuales'> & {
  ventasAnuales: string
  periodoVentasAnuales: string
}

export type FormDraft = Pick<Empresa, 'nombre' | 'ruc' | 'fiscal' | 'contacto' | 'representante' | 'ubicacion'> & {
  general: GeneralDraft
}

export const EMPTY_DRAFT: FormDraft = {
  nombre: '',
  ruc: '',
  general: {
    razonSocial: '', tipoContribuyente: 'Persona Natural', fechaConstitucion: '',
    numeroEmpleados: '', ventasAnuales: '', periodoVentasAnuales: '',
  },
  fiscal: { regimenTributario: '', actividadEconomica: '', obligadoContabilidad: 'No', agenteRetencion: 'No' },
  contacto: { correo: '', telefono: '', sitioWeb: '' },
  representante: { nombre: '', cedula: '' },
  ubicacion: { provincia: '', ciudad: '', direccion: '' },
}

export const STEPS: { n: WizardStep; label: string }[] = [
  { n: 1, label: 'Datos generales' },
  { n: 2, label: 'Datos fiscales' },
  { n: 3, label: 'Contacto y representante' },
  { n: 4, label: 'Revisión' },
]

export function fechaActualEcuadorIso(now = new Date()): string {
  const values = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) => values.find((value) => value.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function validateStep1(draft: FormDraft, structureId: string, now = new Date()) {
  const errors: Record<string, string> = {}
  if (!draft.general.razonSocial.trim()) errors.razonSocial = 'La razón social es obligatoria.'
  if (!draft.nombre.trim()) errors.nombre = 'El nombre comercial es obligatorio.'
  if (!draft.ruc.trim()) errors.ruc = 'El RUC es obligatorio.'
  const today = fechaActualEcuadorIso(now)
  if (!draft.general.fechaConstitucion.trim()) {
    errors.fechaConstitucion = 'La fecha de constitución es obligatoria.'
  } else if (draft.general.fechaConstitucion > today) {
    errors.fechaConstitucion = 'La fecha de constitución no puede ser futura en Ecuador.'
  }
  if (!draft.general.numeroEmpleados.trim()) {
    errors.numeroEmpleados = 'Indica el número de empleados.'
  } else if (!/^\d+$/.test(draft.general.numeroEmpleados.trim())
    || Number(draft.general.numeroEmpleados) > 10_000_000) {
    errors.numeroEmpleados = 'Ingresa un número entero de empleados igual o mayor a cero.'
  }
  const sales = draft.general.ventasAnuales.trim()
  const salesPeriod = draft.general.periodoVentasAnuales.trim()
  if (sales && (!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(sales) || !Number.isFinite(Number(sales.replace(',', '.'))))) {
    errors.ventasAnuales = 'Ingresa las ventas con hasta dos decimales, sin separador de miles.'
  }
  if (sales && !salesPeriod) errors.periodoVentasAnuales = 'Indica el año al que corresponden las ventas.'
  if (!sales && salesPeriod) errors.ventasAnuales = 'Ingresa las ventas del año indicado o deja ambos campos vacíos.'
  if (salesPeriod && (!/^\d{4}$/.test(salesPeriod)
    || Number(salesPeriod) < 2000
    || Number(salesPeriod) > Number(today.slice(0, 4)))) {
    errors.periodoVentasAnuales = 'Elige un año entre 2000 y el año actual de Ecuador.'
  }
  if (!structureId) errors.estructura = 'Selecciona la estructura societaria.'
  return errors
}

export function validateStep2(draft: FormDraft) {
  const errors: Record<string, string> = {}
  if (!draft.fiscal.regimenTributario) errors.regimenTributario = 'Selecciona un régimen tributario.'
  if (!draft.fiscal.actividadEconomica) errors.actividadEconomica = 'Selecciona una actividad económica.'
  return errors
}

export function validateStep3(draft: FormDraft) {
  const errors: Record<string, string> = {}
  if (!draft.contacto.correo.trim()) errors.correo = 'El correo es obligatorio.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.contacto.correo.trim())) {
    errors.correo = 'Ingresa un correo electrónico válido.'
  }
  if (!draft.contacto.telefono.trim()) errors.telefono = 'El teléfono es obligatorio.'
  if (!draft.representante.nombre.trim()) errors.representanteNombre = 'El nombre del representante es obligatorio.'
  if (!draft.representante.cedula.trim()) errors.representanteCedula = 'La cédula del representante es obligatoria.'
  else if (!/^\d{10}$/.test(draft.representante.cedula.trim())) {
    errors.representanteCedula = 'Ingresa los 10 dígitos de la cédula, sin espacios ni guiones.'
  }
  if (!draft.ubicacion.provincia) errors.provincia = 'Selecciona una provincia.'
  if (!draft.ubicacion.ciudad.trim()) errors.ciudad = 'La ciudad es obligatoria.'
  if (!draft.ubicacion.direccion.trim()) errors.direccion = 'La dirección es obligatoria.'
  return errors
}

export function buildIniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean)
  const letras = palabras.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '')
  return letras.join('') || '??'
}
