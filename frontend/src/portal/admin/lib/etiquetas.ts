/**
 * Códigos del backend en lenguaje natural: "EN_REVISION" → "En revisión".
 * Lo que no está en el mapa se pasa a oración ("PRIORITARIO_DEDICADO" → "Prioritario dedicado"),
 * respetando siglas conocidas (SRI, IVA, RUC…).
 */
const ETIQUETAS: Record<string, string> = {
  EN_REVISION: 'En revisión',
  BORRADOR: 'Borrador',
  PUBLICADA: 'Publicada',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  SIN_REGLA_PUBLICADA: 'Sin regla publicada',
  REVISION: 'Revisión',
  PRUEBA: 'En prueba',
  SIN_SUSCRIPCION: 'Sin suscripción',
  CRITICA: 'Crítica',
  EXITO: 'Éxito',
  INTERNAL_ERROR: 'Error interno',
  DEMO_ONLY: 'Demostración',
  DEMO: 'Demostración',
  TODOS: 'Todos',
  NOTICIA: 'Noticia',
  BANNER: 'Banner',
  TUTORIAL: 'Tutorial',
  AVISO: 'Aviso',
  NUMERICO: 'Numérico',
  ACCION: 'Acción',
  CREACION: 'Creación',
  ACTUALIZACION: 'Actualización',
  ELIMINACION: 'Eliminación',
  ANUAL: 'Anual',
  PRIORITARIO_DEDICADO: 'Prioritario dedicado',
  AUTH_LOGIN_FAILURE: 'Inicio de sesión fallido',
  AUTH_LOGIN_SUCCESS: 'Inicio de sesión',
}

const SIGLAS = new Set(['SRI', 'IVA', 'RUC', 'IESS', 'RIMPE', 'IR', 'MFA', '2FA', 'IP', 'API', 'SMTP', 'PDF', 'URL'])

export function etiqueta(codigo: string | null | undefined): string {
  if (codigo === null || codigo === undefined || codigo === '') return '—'
  const limpio = String(codigo).trim()
  // Solo se traducen códigos (mayúsculas, dígitos y guion bajo); el texto normal se deja igual.
  if (!/^[A-Z0-9_ ]+$/.test(limpio) || !/[A-Z]/.test(limpio)) return limpio
  const conocido = ETIQUETAS[limpio]
  if (conocido) return conocido
  if (SIGLAS.has(limpio)) return limpio
  const palabras = limpio.split(/[_\s]+/).filter(Boolean)
  return palabras
    .map((p, i) => {
      if (SIGLAS.has(p)) return p
      const traducida = ETIQUETAS[p]?.toLowerCase() ?? p.toLowerCase()
      return i === 0 ? traducida.charAt(0).toUpperCase() + traducida.slice(1) : traducida
    })
    .join(' ')
}


/** Módulos técnicos del backend (en inglés) con su nombre en la interfaz. */
const MODULOS: Record<string, string> = {
  collaborators: 'Colaboradores',
  companies: 'Empresas',
  company: 'Empresas',
  auth: 'Acceso',
  identity: 'Acceso',
  marketplace: 'Marketplace',
  finance: 'Finanzas',
  financial: 'Finanzas',
  simulations: 'Simulador',
  obligations: 'Obligaciones',
  payments: 'Pagos',
  subscriptions: 'Suscripciones',
  admin: 'Administración',
  notifications: 'Notificaciones',
  tutorials: 'Tutoriales',
}

export function modulo(codigo: string | null | undefined): string {
  if (!codigo) return '—'
  return MODULOS[codigo.toLowerCase()] ?? etiqueta(codigo)
}

/** Reemplaza en un texto libre los nombres de módulo en inglés ("Error HTTP 500 en collaborators"). */
export function conModulosLegibles(texto: string): string {
  return texto.replace(/\b([a-z]+)\b/g, (palabra) => MODULOS[palabra] ?? palabra)
}
