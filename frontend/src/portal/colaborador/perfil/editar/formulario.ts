import type { AuthUser } from '@/auth/AuthContext'
import type { CollaboratorProfilePatch } from '@/api/public'
import type {
  ColaboradorMarketplace,
  EspecialidadColaboradorRelacion,
  HorarioDisponibilidad,
  ModalidadAtencion,
} from '@/portal/types'

// Borrador local: perfil, credenciales y especialidades se guardan en una transacción.
// Servicios y disponibilidad tienen sus propias fases de integración.
export type FormularioPerfil = {
  nombres: string
  apellidos: string
  correo: string
  telefono: string
  pais: string
  ciudad: string
  areaEspecializacion: string
  profesion: string
  trabajoActual: string
  descripcionProfesional: string
  aniosExperiencia: number
  modalidadAtencion: ModalidadAtencion
  paisAtencion: string
  ciudadAtencion: string
  zonaHoraria: string
  tarifaReferencial: number
  cvVisible: boolean
  estadoDisponibilidad: 'DISPONIBLE' | 'NO_DISPONIBLE'
  fotoPerfilUrl?: string
  cvUrl?: string
  numeroLicencia?: string
  entidadEmisora?: string
  archivoCredencialUrl?: string
}

// Catálogo fijo — no existe un catálogo geográfico real en el repo, se usa una lista corta de las
// ciudades más grandes de Ecuador (aceptable para el prototipo).
export const PAISES = ['Ecuador']
export const CIUDADES_ECUADOR = [
  'Quito',
  'Guayaquil',
  'Cuenca',
  'Ambato',
  'Manta',
  'Loja',
  'Portoviejo',
  'Riobamba',
  'Machala',
  'Ibarra',
]

export const MODALIDADES: ModalidadAtencion[] = ['VIRTUAL', 'PRESENCIAL', 'AMBAS']

export const ZONAS_HORARIAS = [
  'America/Guayaquil',
  'America/Bogota',
  'America/Lima',
  'America/Mexico_City',
  'America/New_York',
]

export const MAX_FOTO_BYTES = 5 * 1024 * 1024
export const MAX_ARCHIVO_BYTES = 10 * 1024 * 1024

export function construirFormulario(user: AuthUser | null, colaborador: ColaboradorMarketplace): FormularioPerfil {
  return {
    nombres: user?.nombres ?? '',
    apellidos: user?.apellidos ?? '',
    correo: user?.correo ?? '',
    telefono: user?.telefono ?? '',
    pais: user?.pais ?? '',
    ciudad: user?.ciudad ?? '',
    areaEspecializacion: colaborador.areaEspecializacion,
    profesion: colaborador.profesion,
    trabajoActual: colaborador.trabajoActual ?? '',
    descripcionProfesional: colaborador.descripcionProfesional,
    aniosExperiencia: colaborador.aniosExperiencia ?? 0,
    modalidadAtencion: colaborador.modalidadAtencion,
    paisAtencion: colaborador.paisAtencion,
    ciudadAtencion: colaborador.ciudadAtencion,
    zonaHoraria: colaborador.zonaHoraria,
    tarifaReferencial: colaborador.tarifaReferencial,
    cvVisible: colaborador.cvVisible,
    estadoDisponibilidad: colaborador.estadoDisponibilidad,
    fotoPerfilUrl: colaborador.fotoPerfilUrl,
    cvUrl: colaborador.cvUrl,
    numeroLicencia: colaborador.numeroLicencia,
    entidadEmisora: colaborador.entidadEmisora,
    archivoCredencialUrl: colaborador.archivoCredencialUrl,
  }
}

export function formulariosIguales(a: FormularioPerfil, b: FormularioPerfil): boolean {
  return (Object.keys(a) as (keyof FormularioPerfil)[]).every((clave) => a[clave] === b[clave])
}

export function especialidadesIguales(a: EspecialidadColaboradorRelacion[], b: EspecialidadColaboradorRelacion[]): boolean {
  if (a.length !== b.length) return false
  return a.every((relacion, indice) => {
    const otra = b[indice]
    return (
      relacion.especialidadId === otra.especialidadId &&
      relacion.esPrincipal === otra.esPrincipal &&
      relacion.aniosExperiencia === otra.aniosExperiencia &&
      relacion.activo === otra.activo
    )
  })
}

// A diferencia de `especialidadesIguales` (comparación por índice), los horarios pueden reordenarse al
// agregar/quitar bloques (Tarea 8: `DisponibilidadEditor` hace `filter`/`[...value, nuevo]`), así que la
// comparación se hace por `id` en vez de por posición.
export function horariosIguales(a: HorarioDisponibilidad[], b: HorarioDisponibilidad[]): boolean {
  if (a.length !== b.length) return false
  const porId = new Map(b.map((h) => [h.id, h]))
  return a.every((h) => {
    const otro = porId.get(h.id)
    if (!otro) return false
    return (
      h.diaSemana === otro.diaSemana &&
      h.horaInicio === otro.horaInicio &&
      h.horaFin === otro.horaFin &&
      h.modalidad === otro.modalidad &&
      h.activo === otro.activo
    )
  })
}

export function nombreArchivoDesdeUrl(url: string | undefined, fallback: string): string {
  if (!url) return fallback
  if (url.startsWith('blob:')) return fallback
  const partes = url.split('/')
  return partes[partes.length - 1] || fallback
}

// Validación de "Información personal" (13.2). Devuelve un objeto de errores por campo; vacío = válido.
export function validarInformacionPersonal(f: FormularioPerfil): Record<string, string> {
  const errores: Record<string, string> = {}
  if (!f.nombres.trim()) errores.nombres = 'Ingresa los nombres.'
  else if (f.nombres.trim().length > 100) errores.nombres = 'Los nombres no pueden superar 100 caracteres.'
  if (!f.apellidos.trim()) errores.apellidos = 'Ingresa los apellidos.'
  else if (f.apellidos.trim().length > 100) errores.apellidos = 'Los apellidos no pueden superar 100 caracteres.'
  if (!/^\S+@\S+\.\S+$/.test(f.correo)) errores.correo = 'Ingresa un correo electrónico válido.'
  if (f.telefono.length > 30) errores.telefono = 'El teléfono no puede superar los 30 caracteres.'
  if (f.pais.length > 80) errores.pais = 'El país no puede superar los 80 caracteres.'
  if (f.ciudad.length > 100) errores.ciudad = 'La ciudad no puede superar los 100 caracteres.'
  return errores
}

// Validación de "Información profesional" (13.3).
export function validarInformacionProfesional(f: FormularioPerfil): Record<string, string> {
  const errores: Record<string, string> = {}
  if (!f.areaEspecializacion.trim()) errores.areaEspecializacion = 'Ingresa el área de especialización.'
  else if (f.areaEspecializacion.trim().length > 120) {
    errores.areaEspecializacion = 'El área no puede superar los 120 caracteres.'
  }
  if (!f.profesion.trim()) errores.profesion = 'Ingresa la profesión.'
  else if (f.profesion.trim().length > 120) errores.profesion = 'La profesión no puede superar los 120 caracteres.'
  if (f.trabajoActual.trim().length > 180) {
    errores.trabajoActual = 'El trabajo actual no puede superar los 180 caracteres.'
  }
  if (!f.descripcionProfesional.trim()) errores.descripcionProfesional = 'Ingresa una descripción profesional.'
  else if (f.descripcionProfesional.trim().length > 5000) {
    errores.descripcionProfesional = 'La descripción no puede superar los 5000 caracteres.'
  }
  if (!Number.isInteger(f.aniosExperiencia) || f.aniosExperiencia < 0 || f.aniosExperiencia > 120) {
    errores.aniosExperiencia = 'Ingresa un número entero de años entre 0 y 120.'
  }
  if (!f.paisAtencion.trim()) errores.paisAtencion = 'Selecciona el país de atención.'
  else if (f.paisAtencion.trim().length > 80) errores.paisAtencion = 'El país no puede superar los 80 caracteres.'
  if (!f.ciudadAtencion.trim()) errores.ciudadAtencion = 'Selecciona la ciudad de atención.'
  else if (f.ciudadAtencion.trim().length > 100) {
    errores.ciudadAtencion = 'La ciudad no puede superar los 100 caracteres.'
  }
  if (!f.zonaHoraria.trim()) errores.zonaHoraria = 'Selecciona una zona horaria.'
  else if (f.zonaHoraria.trim().length > 50) {
    errores.zonaHoraria = 'La zona horaria no puede superar los 50 caracteres.'
  }
  if (
    !Number.isFinite(f.tarifaReferencial) ||
    f.tarifaReferencial < 0 ||
    f.tarifaReferencial >= 10_000_000_000_000_000 ||
    Math.abs(f.tarifaReferencial * 100 - Math.round(f.tarifaReferencial * 100)) > 1e-7
  ) {
    errores.tarifaReferencial = 'Ingresa una tarifa válida con hasta dos decimales.'
  }
  return errores
}

export function construirActualizacionPerfil(
  formulario: FormularioPerfil,
  inicial: FormularioPerfil,
): CollaboratorProfilePatch {
  const patch: CollaboratorProfilePatch = {}
  const nombre = formulario.nombres.trim()
  const apellido = formulario.apellidos.trim()
  const telefono = formulario.telefono.trim() || null
  const pais = formulario.pais.trim() || null
  const ciudad = formulario.ciudad.trim() || null
  const area = formulario.areaEspecializacion.trim()
  const profesion = formulario.profesion.trim()
  const trabajo = formulario.trabajoActual.trim() || null
  const descripcion = formulario.descripcionProfesional.trim()
  const paisAtencion = formulario.paisAtencion.trim() || null
  const ciudadAtencion = formulario.ciudadAtencion.trim() || null
  const zonaHoraria = formulario.zonaHoraria.trim()

  if (nombre !== inicial.nombres.trim()) patch.nombres = nombre
  if (apellido !== inicial.apellidos.trim()) patch.apellidos = apellido
  if (telefono !== (inicial.telefono.trim() || null)) patch.telefono = telefono
  if (pais !== (inicial.pais.trim() || null)) patch.pais = pais
  if (ciudad !== (inicial.ciudad.trim() || null)) patch.ciudad = ciudad
  if (area !== inicial.areaEspecializacion.trim()) patch.area_especializacion = area
  if (profesion !== inicial.profesion.trim()) patch.profesion = profesion
  if (trabajo !== (inicial.trabajoActual.trim() || null)) patch.trabajo_actual = trabajo
  if (descripcion !== inicial.descripcionProfesional.trim()) {
    patch.descripcion_profesional = descripcion
  }
  if (formulario.modalidadAtencion !== inicial.modalidadAtencion) {
    patch.modalidad_atencion = formulario.modalidadAtencion
  }
  if (paisAtencion !== (inicial.paisAtencion.trim() || null)) patch.pais_atencion = paisAtencion
  if (ciudadAtencion !== (inicial.ciudadAtencion.trim() || null)) {
    patch.ciudad_atencion = ciudadAtencion
  }
  if (zonaHoraria !== inicial.zonaHoraria.trim()) patch.zona_horaria = zonaHoraria
  if (formulario.tarifaReferencial !== inicial.tarifaReferencial) {
    patch.tarifa_referencial = formulario.tarifaReferencial.toFixed(2)
  }
  if (formulario.aniosExperiencia !== inicial.aniosExperiencia) {
    patch.anios_experiencia = formulario.aniosExperiencia
  }
  if (formulario.estadoDisponibilidad !== inicial.estadoDisponibilidad) {
    patch.estado_disponibilidad = formulario.estadoDisponibilidad
  }
  const licencia = formulario.numeroLicencia?.trim() || null
  const emisora = formulario.entidadEmisora?.trim() || null
  if (licencia !== (inicial.numeroLicencia?.trim() || null)) patch.numero_licencia = licencia
  if (emisora !== (inicial.entidadEmisora?.trim() || null)) patch.entidad_emisora = emisora
  return patch
}

export type ActualizarCampo = <K extends keyof FormularioPerfil>(clave: K, valor: FormularioPerfil[K]) => void
