/**
 * Contrato de la capa de visualización del portal empresa.
 *
 * Estas props son el acuerdo entre las tres pistas del rediseño: cambiarlas
 * requiere pedírselo a la Persona A (dueña de este archivo). Cada componente
 * vive en `charts/<Nombre>.tsx` y tiene un solo dueño, anotado en su archivo.
 */
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/* ── Tipos base ─────────────────────────────────────────────────────────── */

export type Semaforo = 'VERDE' | 'AMARILLO' | 'ROJO' | 'NO_DISPONIBLE' | 'NO_INTERPRETABLE'

export type Factor = 'LIQUIDEZ' | 'SOLVENCIA' | 'GESTION' | 'RENTABILIDAD'

/** Unidad en la que se expresa un valor. Decide su formato (ver `format.ts`). */
export type UnidadValor = 'MONEDA' | 'PORCENTAJE' | 'VECES' | 'DIAS' | 'NUMERO'

/** Color de identidad de una serie: 1 ingresos, 2 gastos, 3 utilidad. */
export type SerieColor = 'series-1' | 'series-2' | 'series-3'

/** Periodo mensual en ISO, por ejemplo `2026-10-01`. */
export type PeriodoISO = string

/** Fecha en ISO, por ejemplo `2026-12-03`. */
export type FechaISO = string

/** Cambio de un valor contra las mismas fechas del año anterior. */
export type Delta = {
  /** Diferencia absoluta en la unidad del valor (para PORCENTAJE, en fracción: 0.012 = 1,2 pp). */
  valor: number
  /**
   * true si el cambio es bueno para la empresa (según `mejor_si_mayor`),
   * false si es malo, null si no hay criterio. Decide el color, nunca la dirección.
   */
  favorable: boolean | null
  /** Fracción sobre el valor anterior; si existe, se muestra en lugar de la diferencia. */
  porcentaje?: number | null
  /** Con qué se compara: "nov 2025". */
  referencia?: string
}

/** Estados comunes a toda vista de datos. */
export type EstadoCarga = {
  cargando?: boolean
  /** Mensaje de error; si existe, se muestra con el botón de reintento. */
  error?: string | null
  onReintentar?: () => void
}

/* ── Persona A ──────────────────────────────────────────────────────────── */

export type KpiTileProps = EstadoCarga & {
  titulo: string
  ayudaTema?: string
  ayudaTexto?: string
  valor: number | null
  unidad: UnidadValor
  icon?: LucideIcon
  /** Línea pequeña bajo el valor: periodo, explicación corta. */
  subtitulo?: string
  delta?: Delta | null
  /** Últimos valores para la sparkline, del más antiguo al más reciente. */
  serie?: (number | null)[]
  semaforo?: Semaforo
  /** Si existe, la tarjeta completa navega a esta ruta. */
  href?: string
}

export type SparklineProps = {
  valores: (number | null)[]
  /** Qué representa, para lectores de pantalla. */
  ariaLabel: string
  tono?: 'neutro' | 'positivo' | 'negativo'
  alto?: number
}

export type TrendSerie = {
  id: string
  nombre: string
  color: SerieColor
  /** Un valor por periodo, alineado con `periodos`. null = sin dato. */
  valores: (number | null)[]
}

export type TrendChartProps = EstadoCarga & {
  titulo: string
  descripcion?: string
  periodos: PeriodoISO[]
  series: TrendSerie[]
  unidad: UnidadValor
  /** Línea y área permiten eje sin cero; barras siempre parten de cero. */
  forma?: 'linea' | 'area' | 'barras'
  alto?: number
  /** Texto del estado vacío cuando hay menos de 2 periodos. */
  mensajeVacio?: string
  /** Controles opcionales a la derecha del título (por ejemplo `RangeTabs`). */
  acciones?: ReactNode
}

export type ProgressRingProps = {
  /** Fracción entre 0 y 1. */
  valor: number
  etiqueta: string
  detalle?: string
  tamano?: 'sm' | 'md' | 'lg'
  tono?: Semaforo | 'neutro'
}

export type ConteoSemaforo = Record<Semaforo, number>

export type HealthHeroProps = EstadoCarga & {
  /** Viene de `/diagnostic`. Solo con CALCULADO se muestra un puntaje. */
  estado: 'CALCULADO' | 'REGLAS_NO_VALIDADA' | 'SIN_DATOS'
  puntaje: number | null
  etiqueta?: string
  conteo: ConteoSemaforo
  factores?: { factor: Factor; puntaje: number | null }[]
  periodo?: PeriodoISO
  ayudaTema?: string
  ayudaTexto?: string
}

export type SemaforoCelda = {
  codigo: string
  nombre: string
  factor: Factor
  semaforo: Semaforo
  valorFormateado: string
}

export type SemaforoHeatmapProps = {
  celdas: SemaforoCelda[]
  onSeleccionar?: (codigo: string) => void
}

/* ── Persona B ──────────────────────────────────────────────────────────── */

export type Umbrales = {
  bueno: number
  regular: number
  mejorSiMayor: boolean
}

export type BulletIndicatorProps = {
  codigo: string
  nombre: string
  valor: number | null
  unidad: UnidadValor
  semaforo: Semaforo
  /** null mientras el backend no exponga los umbrales: se pinta solo la zona actual. */
  umbrales: Umbrales | null
  anterior?: number | null
  /** Con qué se compara: "nov 2025". */
  referencia?: string
  /** Dirección favorable cuando no se muestran umbrales. */
  mejorSiMayor?: boolean | null
}

export type FactorBarsProps = {
  factores: { factor: Factor; puntaje: number | null; conteo: ConteoSemaforo }[]
}

export type SmallMultiplesProps = {
  periodos: PeriodoISO[]
  items: {
    codigo: string
    nombre: string
    unidad: UnidadValor
    valores: (number | null)[]
    semaforo?: Semaforo
  }[]
  columnas?: 2 | 3 | 4
}

export type DumbbellFila = {
  id: string
  nombre: string
  a: number | null
  b: number | null
  unidad: UnidadValor
  mejorSiMayor: boolean | null
}

export type DumbbellChartProps = {
  etiquetaA: string
  etiquetaB: string
  filas: DumbbellFila[]
}

export type DataTableColumna<T> = {
  id: string
  titulo: string
  alinear?: 'inicio' | 'fin' | 'centro'
  render: (fila: T) => ReactNode
  /** Si existe, la columna se puede ordenar con este valor. */
  valorOrden?: (fila: T) => number | string | null
}

export type DataTableProps<T> = {
  /** Describe la tabla para lectores de pantalla. */
  caption: string
  columnas: DataTableColumna<T>[]
  filas: T[]
  claveFila: (fila: T) => string
  ordenInicial?: { columna: string; direccion: 'asc' | 'desc' }
  vacio?: ReactNode
  /** Si existe, la tabla se pagina con esta cantidad de filas por página. */
  porPagina?: number
}

/* ── Persona C ──────────────────────────────────────────────────────────── */

export type WaterfallPaso = {
  id: string
  etiqueta: string
  valor: number
  tipo: 'inicio' | 'suma' | 'resta' | 'total'
}

export type WaterfallChartProps = {
  titulo: string
  pasos: WaterfallPaso[]
  unidad: UnidadValor
  ayudaTema?: string
  ayudaTexto?: string
}

export type DivergingBarsProps = {
  titulo: string
  filas: { id: string; etiqueta: string; variacion: number | null; favorable: boolean | null }[]
  unidad: UnidadValor
}

export type StackedBar100Props = {
  titulo: string
  segmentos: { id: string; etiqueta: string; valor: number }[]
}

export type RangeTabsProps<T extends string = string> = {
  /** Nombre accesible del grupo, por ejemplo "Rango de periodos". */
  etiqueta: string
  opciones: { id: T; etiqueta: string }[]
  valor: T
  onCambio: (valor: T) => void
}

export type EstadoObligacion = 'VENCIDA' | 'PROXIMA' | 'PENDIENTE' | 'CUMPLIDA'

export type ObligacionesTimelineProps = {
  /** Fecha de referencia; inyectable para tests. */
  hoy: FechaISO
  /** Ventana visible en días desde `hoy`. Por defecto 30. */
  dias?: number
  items: {
    id: string
    nombre: string
    vence: FechaISO
    estado: EstadoObligacion
    monto?: number | null
    href?: string
  }[]
}

export type UsageMeterProps = {
  etiqueta: string
  usado: number
  /** null = ilimitado. */
  limite: number | null
  unidad?: string
}
