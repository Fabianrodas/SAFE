// Dueño: Persona B. Lógica pura de BulletIndicator, DumbbellChart y DataTable (con tests).
import type { DataTableColumna, DumbbellFila, Semaforo, Umbrales } from '../types'

function finito(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Dominio de la pista: desde 0 (o el mínimo negativo) hasta el mayor valor con holgura. */
export function dominioBullet(valores: (number | null | undefined)[]): [number, number] {
  const v = valores.filter(finito)
  if (v.length === 0) return [0, 1]
  const lo = Math.min(0, ...v)
  const hi = Math.max(...v)
  if (hi <= lo) return [lo, lo + 1]
  return [lo, hi + (hi - lo) * 0.25]
}

/** Zonas del semáforo de izquierda a derecha, con sus bordes. */
export function zonasBullet(u: Umbrales, dominio: [number, number]): { desde: number; hasta: number; semaforo: Semaforo }[] {
  const [a, b] = u.bueno < u.regular ? [u.bueno, u.regular] : [u.regular, u.bueno]
  const orden: Semaforo[] = u.mejorSiMayor ? ['ROJO', 'AMARILLO', 'VERDE'] : ['VERDE', 'AMARILLO', 'ROJO']
  const bordes = [dominio[0], a, b, dominio[1]]
  return orden.map((semaforo, i) => ({ desde: bordes[i], hasta: bordes[i + 1], semaforo })).filter((z) => z.hasta > z.desde)
}

/** true = mejora, false = empeora, null = sin cambio o sin criterio. */
export function cambioFavorable(fila: Pick<DumbbellFila, 'a' | 'b' | 'mejorSiMayor'>): boolean | null {
  if (fila.a === null || fila.b === null || fila.mejorSiMayor === null || fila.a === fila.b) return null
  return fila.mejorSiMayor ? fila.b > fila.a : fila.b < fila.a
}

/** Cambio relativo de A a B (0.13 = +13 %). null sin ambos valores o con A en cero. */
export function variacionRelativa(fila: Pick<DumbbellFila, 'a' | 'b'>): number | null {
  if (fila.a === null || fila.b === null || fila.a === 0) return null
  const v = (fila.b - fila.a) / Math.abs(fila.a)
  return Number.isFinite(v) ? v : null
}

/** Límite simétrico de la escala común: el mayor cambio con holgura, mínimo ±5 %. */
export function escalaCambio(variaciones: (number | null)[]): number {
  const max = Math.max(0, ...variaciones.filter((v): v is number => v !== null).map(Math.abs))
  return Math.max(0.05, Math.ceil(max * 1.1 * 20) / 20)
}

/** null siempre al final, sin importar la dirección. */
export function ordenarFilas<T>(filas: T[], columna: DataTableColumna<T> | undefined, direccion: 'asc' | 'desc'): T[] {
  if (!columna?.valorOrden) return filas
  const valor = columna.valorOrden
  const signo = direccion === 'asc' ? 1 : -1
  return [...filas].sort((x, y) => {
    const a = valor(x)
    const b = valor(y)
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
    if (typeof a === 'number' && typeof b === 'number') return (a - b) * signo
    return String(a).localeCompare(String(b), 'es') * signo
  })
}
