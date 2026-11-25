import { obligacionPorCodigo } from './catalogo'

type Resultado = { created_count: number; existing_count: number; skipped: { codigo: string; reason: string }[] }

const MOTIVO: Record<string, string> = {
  NO_RULE_CONFIGURED: 'todavía no tienen una regla de cálculo publicada',
  NO_MATCHING_RULE: 'no tienen una regla que aplique a tu tipo de empresa',
  AMBIGUOUS_ACTIVE_RULES: 'tienen reglas en revisión por el equipo de SAFE',
  UNSUPPORTED_PERIODICITY: 'se presentan en fechas que el calendario aún no calcula',
}

const esCodigo = (texto: string) => /^[A-Z0-9_]+$/.test(texto)

/** Resumen de la generación del calendario en lenguaje de cliente, sin códigos internos. */
export function mensajeGeneracion(r: Resultado): { resumen: string; detalles: string[] } {
  const resumen = r.created_count > 0
    ? `Agregamos ${r.created_count} ${r.created_count === 1 ? 'obligación' : 'obligaciones'} a tu calendario${r.existing_count ? `; ${r.existing_count} ya estaban registradas` : ''}.`
    : r.skipped.length > 0
      ? 'No se generaron obligaciones nuevas: algunas todavía no se pueden calcular automáticamente.'
      : 'Tu calendario ya está al día; no había obligaciones nuevas para agregar.'
  const porMotivo = new Map<string, string[]>()
  for (const s of r.skipped) {
    const motivo = MOTIVO[s.reason] ?? (esCodigo(s.reason) ? 'no se pueden calcular por ahora' : s.reason)
    const nombre = obligacionPorCodigo(s.codigo)?.nombre ?? (esCodigo(s.codigo) ? 'Otra obligación' : s.codigo)
    porMotivo.set(motivo, [...(porMotivo.get(motivo) ?? []), nombre])
  }
  const detalles = [...porMotivo].map(([motivo, nombres]) => {
    const frase = `${nombres.join(', ')}: ${motivo}`
    return /[.!?]$/.test(frase) ? frase : `${frase}.`
  })
  if (r.skipped.length > 0) detalles.push('Mientras tanto, puedes registrarlas con un profesional desde el Marketplace.')
  return { resumen, detalles }
}
