const TIME_ZONE = 'America/Guayaquil'

/** Fecha de hoy (YYYY-MM-DD) en Ecuador, sin depender de la zona del navegador ni de UTC. */
export function hoyEcuador(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}
