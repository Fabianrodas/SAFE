export function formatUSD(valor: number): string {
  const formatted = new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.abs(valor))
  return valor < 0 ? `-${formatted}` : formatted
}

export function formatPorcentaje(valor: number): string {
  return `${(valor * 100).toFixed(1)}%`
}

export function formatPeriodo(periodoISO: string): string {
  const [anio, mes] = periodoISO.split('-').map(Number)
  const fecha = new Date(anio, mes - 1, 1)
  const texto = fecha.toLocaleDateString('es-EC', { month: 'long', year: 'numeric' })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function formatPeriodoRango(inicioISO: string, finISO?: string | null): string {
  const inicio = formatPeriodo(inicioISO)
  if (!finISO || inicioISO.slice(0, 7) === finISO.slice(0, 7)) return inicio
  return `${inicio} – ${formatPeriodo(finISO)}`
}

const ZONA_HORARIA_ECUADOR = 'America/Guayaquil'

function partesMesEcuador(ahora: Date): { anio: number; mes: number } {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_HORARIA_ECUADOR,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(ahora)
  return {
    anio: Number(partes.find((parte) => parte.type === 'year')?.value),
    mes: Number(partes.find((parte) => parte.type === 'month')?.value),
  }
}

/** Primer día del mes en curso según la hora de Ecuador continental. */
export function mesActualEcuador(ahora = new Date()): string {
  const { anio, mes } = partesMesEcuador(ahora)
  return `${anio}-${String(mes).padStart(2, '0')}-01`
}

/** Primer día del último mes que ya terminó en el horario de Ecuador continental. */
export function ultimoMesCerrado(ahora = new Date()): string {
  let { anio, mes } = partesMesEcuador(ahora)
  mes -= 1
  if (mes === 0) {
    mes = 12
    anio -= 1
  }
  return `${anio}-${String(mes).padStart(2, '0')}-01`
}

/** Indica si el mes ya terminó según la hora de Ecuador, no según el equipo del usuario. */
export function periodoEstaCerrado(periodo: string, ahora = new Date()): boolean {
  const mesPeriodo = periodo.match(/^(\d{4}-(?:0[1-9]|1[0-2]))(?:-01)?$/)?.[1]
  if (!mesPeriodo) return false
  return mesPeriodo <= ultimoMesCerrado(ahora).slice(0, 7)
}

/** Usa la clasificación guardada; calcula el mes solo para registros antiguos sin ese dato. */
export function periodoEsElegible(periodo: string, cerrado?: boolean, ahora = new Date()): boolean {
  return cerrado ?? periodoEstaCerrado(periodo, ahora)
}
