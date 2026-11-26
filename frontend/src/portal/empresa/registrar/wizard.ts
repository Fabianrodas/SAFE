import type { Empresa } from '@/portal/types'

export type WizardStep = 1 | 2 | 3 | 4

export type FormDraft = Pick<Empresa, 'nombre' | 'ruc' | 'general' | 'fiscal' | 'contacto' | 'representante' | 'ubicacion'>

export const EMPTY_DRAFT: FormDraft = {
  nombre: '',
  ruc: '',
  general: { razonSocial: '', tipoContribuyente: 'Persona Natural', fechaConstitucion: '', numeroEmpleados: '' },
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

export function validateStep1(draft: FormDraft, structureId: string) {
  const errors: Record<string, string> = {}
  if (!draft.general.razonSocial.trim()) errors.razonSocial = 'La razón social es obligatoria.'
  if (!draft.nombre.trim()) errors.nombre = 'El nombre comercial es obligatorio.'
  if (!draft.ruc.trim()) errors.ruc = 'El RUC es obligatorio.'
  if (!draft.general.fechaConstitucion.trim()) errors.fechaConstitucion = 'La fecha de constitución es obligatoria.'
  if (!draft.general.numeroEmpleados.trim()) errors.numeroEmpleados = 'Indica el número de empleados.'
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
