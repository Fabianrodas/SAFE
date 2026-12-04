import { obligacionPorCodigo } from './catalogo'

type Resultado = {
  created_count: number
  recalculated_count: number
  existing_count: number
  skipped: { codigo: string; reason: string }[]
}

const MOTIVO: Record<string, string> = {
  NO_RULE_CONFIGURED: 'todavía no tienen una regla de cálculo publicada',
  NO_PUBLISHED_RULE: 'todavía no tienen una regla de cálculo aprobada',
  RULE_PENDING_REVIEW: 'tienen una regla que el equipo SAFE aún está revisando',
  NO_MATCHING_RULE: 'no tienen una regla que aplique a tu tipo de empresa',
  OUTSIDE_VALIDITY: 'la regla publicada todavía no cubre ese periodo',
  AMBIGUOUS_ACTIVE_RULES: 'tienen reglas en revisión por el equipo de SAFE',
  UNSUPPORTED_PERIODICITY: 'se presentan en fechas que el calendario aún no calcula',
  DATE_FORMULA_OR_PERIODICITY_UNSUPPORTED: 'SAFE todavía no tiene una regla revisada para calcular su fecha',
  MISSING_NORMATIVE_PARAMETER: 'falta la tabla oficial de vencimientos por noveno dígito',
  MISSING_HOLIDAY_CALENDAR: 'falta cargar el calendario de feriados aplicable',
  HOLIDAY_CALENDAR_INVALID_OR_OUT_OF_RANGE: 'el calendario de feriados no cubre la fecha de vencimiento',
  MISSING_LOCAL_HOLIDAY_COVERAGE: 'no está disponible el calendario de feriados de tu cantón',
  MISSING_LOCALITY: 'falta registrar la provincia o ciudad de la empresa',
  INVALID_COMPANY_RUC: 'el RUC de la empresa no tiene un formato válido',
  INVALID_DUE_DAY_PARAMETER: 'la tabla de vencimientos no contiene un día válido',
  SPECIAL_TAXPAYER_DEADLINE_NOT_SUPPORTED: 'su fecha debe confirmarse con el calendario para contribuyentes especiales',
  LARGE_TAXPAYER_HOLIDAY_RULE_NOT_SUPPORTED: 'su calendario de feriados necesita una regla especial',
}

const esCodigo = (texto: string) => /^[A-Z0-9_]+$/.test(texto)

/** Resumen de la generación del calendario en lenguaje de cliente, sin códigos internos. */
export function mensajeGeneracion(r: Resultado): { resumen: string; detalles: string[] } {
  const saltadasAplicables = r.skipped.filter((item) => item.reason !== 'PROFILE_PERIODICITY_NOT_APPLICABLE')
  const acciones: string[] = []
  if (r.created_count > 0) {
    acciones.push(
      'Agregamos ' + r.created_count + ' ' +
      (r.created_count === 1 ? 'obligación nueva' : 'obligaciones nuevas') +
      ' a tu calendario.',
    )
  }
  if (r.recalculated_count > 0) {
    acciones.push(
      'Actualizamos la fecha de ' + r.recalculated_count + ' ' +
      (r.recalculated_count === 1 ? 'obligación registrada' : 'obligaciones registradas') + '.',
    )
  }
  if (r.existing_count > 0 && acciones.length > 0) {
    acciones.push(
      r.existing_count + ' ' + (r.existing_count === 1 ? 'ya estaba' : 'ya estaban') + ' al día.',
    )
  }
  const resumen = acciones.length > 0
    ? acciones.join(' ')
    : saltadasAplicables.length > 0
      ? 'No se generaron obligaciones nuevas: algunas todavía no se pueden calcular automáticamente.'
      : 'Tu calendario ya está al día; no había obligaciones nuevas para agregar.'
  const porMotivo = new Map<string, string[]>()
  for (const s of saltadasAplicables) {
    const motivo = MOTIVO[s.reason] ?? (esCodigo(s.reason) ? 'no se pueden calcular por ahora' : s.reason)
    const nombre = obligacionPorCodigo(s.codigo)?.nombre ?? (esCodigo(s.codigo) ? 'Otra obligación' : s.codigo)
    porMotivo.set(motivo, [...(porMotivo.get(motivo) ?? []), nombre])
  }
  const detalles = [...porMotivo].map(([motivo, nombres]) => {
    const frase = `${nombres.join(', ')}: ${motivo}`
    return /[.!?]$/.test(frase) ? frase : `${frase}.`
  })
  return { resumen, detalles }
}
