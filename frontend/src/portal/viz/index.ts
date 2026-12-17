/**
 * Punto de entrada único de la capa de visualización del portal empresa.
 * Las pantallas importan solo desde aquí: `import { KpiTile } from '@/portal/viz'`.
 * Dueña de este archivo: Persona A. Ver el reparto en el plan del rediseño.
 */
export * from './types'
export { capitalizar, formatCambio, formatDelta, formatEje, formatMesCorto, formatMesLargo, formatValor } from './format'

// Núcleo (Persona A)
export { ChartFrame, type ChartFrameProps } from './core/ChartFrame'
export { ChartDataTable } from './core/ChartDataTable'
export { Legend, type LegendItem } from './core/Legend'
export { ChartSkeleton, Skeleton } from './core/Skeleton'
export { crearEscalas, dominioY, MARGEN_POR_DEFECTO, type EscalasGrafico, type FormaGrafico, type Margen } from './core/scales'
export { useElementSize } from './core/useElementSize'
export { AnimatedNumber, Reveal } from './core/motion'
export { DURACION, EASE_OUT, useReducedMotion } from './core/motion-tokens'
export { aSemaforo, SEMAFORO_META } from './core/semaforo'
export { SemaforoBadge } from './charts/SemaforoBadge'

// Persona A
export { KpiTile } from './charts/KpiTile'
export { Sparkline } from './charts/Sparkline'
export { TrendChart } from './charts/TrendChart'
export { DesempenoFinanciero } from './charts/DesempenoFinanciero'
export type { SerieDesempeno } from './charts/desempeno'
export { ProgressRing } from './charts/ProgressRing'
export { HealthHero } from './charts/HealthHero'
export { SemaforoHeatmap } from './charts/SemaforoHeatmap'

// Persona B
export { BulletIndicator } from './charts/BulletIndicator'
export { FactorBars } from './charts/FactorBars'
export { SmallMultiples } from './charts/SmallMultiples'
export { DumbbellChart } from './charts/DumbbellChart'
export { DataTable } from './charts/DataTable'

// Persona C
export { WaterfallChart } from './charts/WaterfallChart'
export { DivergingBars } from './charts/DivergingBars'
export { StackedBar100 } from './charts/StackedBar100'
export { RangeTabs } from './charts/RangeTabs'
export { ObligacionesTimeline } from './charts/ObligacionesTimeline'
export { UsageMeter } from './charts/UsageMeter'
