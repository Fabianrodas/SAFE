import { EMPTY_DRAFT, type FormDraft, type WizardStep } from './wizard'

const VERSION = 1
const TIEMPO_VIDA_MS = 24 * 60 * 60 * 1000
const PREFIJO_CLAVE = 'safe.portal.empresa-registro-borrador.v1:'

export type BorradorRegistroEmpresa = {
  draft: FormDraft
  step: WizardStep
  structureId: string
  savedAt: number
}

type RegistroGuardado = BorradorRegistroEmpresa & { version: number }

export function claveBorradorRegistroEmpresa(userId: string): string {
  return `${PREFIJO_CLAVE}${encodeURIComponent(userId)}`
}

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sonTextos(value: unknown, keys: readonly string[]): value is Record<string, string> {
  return esObjeto(value) && keys.every((key) => typeof value[key] === 'string')
}

function esDraft(value: unknown): value is FormDraft {
  return esObjeto(value)
    && typeof value.nombre === 'string'
    && typeof value.ruc === 'string'
    && sonTextos(value.general, ['razonSocial', 'tipoContribuyente', 'fechaConstitucion', 'numeroEmpleados'])
    && sonTextos(value.fiscal, ['regimenTributario', 'actividadEconomica', 'obligadoContabilidad', 'agenteRetencion'])
    && sonTextos(value.contacto, ['correo', 'telefono', 'sitioWeb'])
    && sonTextos(value.representante, ['nombre', 'cedula'])
    && sonTextos(value.ubicacion, ['provincia', 'ciudad', 'direccion'])
}

function tieneDatosUtiles(draft: FormDraft): boolean {
  return Boolean(
    draft.nombre.trim()
    || draft.general.razonSocial.trim()
    || draft.general.tipoContribuyente !== EMPTY_DRAFT.general.tipoContribuyente
    || draft.general.fechaConstitucion.trim()
    || draft.general.numeroEmpleados.trim()
    || draft.fiscal.regimenTributario.trim()
    || draft.fiscal.actividadEconomica.trim()
    || draft.fiscal.obligadoContabilidad !== EMPTY_DRAFT.fiscal.obligadoContabilidad
    || draft.fiscal.agenteRetencion !== EMPTY_DRAFT.fiscal.agenteRetencion
    || draft.contacto.correo.trim()
    || draft.contacto.telefono.trim()
    || draft.contacto.sitioWeb.trim()
    || draft.representante.nombre.trim()
    || draft.ubicacion.provincia.trim()
    || draft.ubicacion.ciudad.trim()
    || draft.ubicacion.direccion.trim(),
  )
}

function minimizarDatos(draft: FormDraft): FormDraft {
  return {
    ...draft,
    ruc: '',
    general: { ...draft.general },
    fiscal: { ...draft.fiscal },
    contacto: { ...draft.contacto },
    representante: { ...draft.representante, cedula: '' },
    ubicacion: { ...draft.ubicacion },
  }
}

export function guardarBorradorRegistroEmpresa(
  userId: string,
  draft: FormDraft,
  step: WizardStep,
  structureId: string,
  now = Date.now(),
): void {
  if (!userId) return
  try {
    const key = claveBorradorRegistroEmpresa(userId)
    if (!tieneDatosUtiles(draft)) {
      sessionStorage.removeItem(key)
      return
    }
    const saved: RegistroGuardado = {
      version: VERSION,
      draft: minimizarDatos(draft),
      step,
      structureId,
      savedAt: now,
    }
    sessionStorage.setItem(key, JSON.stringify(saved))
  } catch {
    // El registro debe seguir disponible aunque el navegador bloquee el almacenamiento de sesión.
  }
}

export function leerBorradorRegistroEmpresa(
  userId: string,
  now = Date.now(),
): BorradorRegistroEmpresa | null {
  if (!userId) return null
  const key = claveBorradorRegistroEmpresa(userId)
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!esObjeto(parsed)) throw new Error('Borrador inválido')
    const { version, savedAt, step, structureId, draft } = parsed
    const valido = version === VERSION
      && typeof savedAt === 'number'
      && Number.isFinite(savedAt)
      && savedAt <= now
      && now - savedAt <= TIEMPO_VIDA_MS
      && (step === 1 || step === 2 || step === 3 || step === 4)
      && typeof structureId === 'string'
      && esDraft(draft)
    if (!valido) throw new Error('Borrador inválido o vencido')
    return {
      draft: { ...draft, ruc: '', representante: { ...draft.representante, cedula: '' } },
      step,
      structureId,
      savedAt,
    }
  } catch {
    try { sessionStorage.removeItem(key) } catch { /* almacenamiento bloqueado */ }
    return null
  }
}

export function borrarBorradorRegistroEmpresa(userId: string): void {
  if (!userId) return
  try { sessionStorage.removeItem(claveBorradorRegistroEmpresa(userId)) } catch { /* almacenamiento bloqueado */ }
}
