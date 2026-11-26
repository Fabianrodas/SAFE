/**
 * Códigos del backend en lenguaje natural: "EN_REVISION" → "En revisión".
 * Lo que no está en el mapa se pasa a oración ("PRIORITARIO_DEDICADO" → "Prioritario dedicado"),
 * respetando siglas conocidas (SRI, IVA, RUC…).
 */
const ETIQUETAS: Record<string, string> = {
  EN_REVISION: 'En revisión',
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

