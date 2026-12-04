const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function formatFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-').map(Number)
  return `${dia} ${MESES_CORTO[mes - 1]} ${anio}`
}

export function mensajeAjusteFecha(motivo: string): string {
  const mensajes: Record<string, string> = {
    FIN_DE_SEMANA: 'La fecha se trasladó porque caía en fin de semana.',
    FERIADO_NACIONAL: 'La fecha se trasladó por un feriado nacional.',
    FERIADO_LOCAL: 'La fecha se trasladó por un feriado local.',
    FIN_DE_SEMANA_Y_FERIADO_NACIONAL: 'La fecha se trasladó por fin de semana y feriado nacional.',
    FIN_DE_SEMANA_Y_FERIADO_LOCAL: 'La fecha se trasladó por fin de semana y feriado local.',
    FERIADO_NACIONAL_Y_LOCAL: 'La fecha se trasladó por feriados nacional y local.',
    FIN_DE_SEMANA_Y_FERIADO_NACIONAL_Y_LOCAL: 'La fecha se trasladó por fin de semana y feriados nacional y local.',
    TRASLADO_ULTIMO_DIA_HABIL: 'El traslado habría pasado al mes siguiente; por eso se aplicó el último día hábil del mes de vencimiento.',
  }
  return mensajes[motivo] ?? 'La fecha se ajustó según el calendario tributario vigente.'
}

export function formatDias(n: number): string {
  const abs = Math.abs(n)
  return `${abs} ${abs === 1 ? 'día' : 'días'}`
}

export function capitalizar(texto: string): string {
  return texto.charAt(0) + texto.slice(1).toLowerCase()
}
