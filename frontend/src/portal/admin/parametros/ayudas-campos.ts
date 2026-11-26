/** Textos de la (i) del modo guiado en Parámetros normativos, por clave de campo. */
export const AYUDA_PARAMETROS = {
  codigo: 'Identificador interno, único y estable. Lo usan las fórmulas y las reglas; evita cambiarlo una vez en uso.',
  vigente_desde: 'Fecha desde la que aplica esta versión. Las versiones anteriores se conservan para el historial.',
  vigente_hasta: 'Déjalo vacío si la versión no tiene fecha de fin.',
  institucion: 'Entidad que exige la obligación, por ejemplo SRI o IESS.',
  periodicidad: 'Cada cuánto se presenta: mensual, semestral o anual.',
  umbral_bueno: 'Desde este valor el indicador se muestra en verde.',
  umbral_regular: 'Desde este valor el indicador se muestra en amarillo; por debajo, en rojo.',
  peso_salud_financiera: 'Cuánto pesa este indicador en el puntaje de salud financiera.',
  formula_validada: 'Márcalo solo cuando un experto haya revisado la fórmula.',
  prioridad: 'Orden en que se evalúan las reglas cuando varias aplican a la misma empresa.',
} as const
