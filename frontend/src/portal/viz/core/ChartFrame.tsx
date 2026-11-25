import { useId, useState, type ReactNode } from 'react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { RotateCcw, Table2, LineChart } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { EstadoCarga } from '../types'
import { ChartSkeleton } from './Skeleton'
import { Legend, type LegendItem } from './Legend'
import { useElementSize } from './useElementSize'

export type ChartFrameProps = EstadoCarga & {
  titulo: string
  ayudaTema?: string
  ayudaTexto?: string
  descripcion?: string
  /** Controles a la derecha del título (rango, vista). */
  acciones?: ReactNode
  leyenda?: LegendItem[]
  /** Alto del área de dibujo en px; se reserva también mientras carga. */
  alto?: number
  /** true cuando no hay datos suficientes para dibujar. */
  vacio?: boolean
  mensajeVacio?: string
  /**
   * Resumen de una frase para lectores de pantalla: el hallazgo, no la descripción.
   * Ejemplo: "Los ingresos subieron 13 % entre mayo y octubre".
   */
  resumen?: string
  /** Vista de tabla equivalente al gráfico. Si existe, aparece el botón "Ver tabla". */
  tabla?: ReactNode
  className?: string
  /** Recibe el ancho real disponible para dibujar en píxeles. */
  children: (medidas: { ancho: number; alto: number }) => ReactNode
}

/**
 * Marco común de todos los gráficos del portal empresa (dueña: Persona A).
 * Resuelve título, estados (carga, error, vacío), leyenda, medida responsive
 * y la alternativa en tabla, para que cada gráfico solo dibuje sus marcas.
 */
export function ChartFrame({
  titulo,
  ayudaTema,
  ayudaTexto,
  descripcion,
  acciones,
  leyenda = [],
  alto = 240,
  vacio = false,
  mensajeVacio = 'Todavía no hay datos suficientes para este gráfico.',
  resumen,
  tabla,
  cargando = false,
  error = null,
  onReintentar,
  className,
  children,
}: ChartFrameProps) {
  const tituloId = useId()
  const resumenId = useId()
  const [verTabla, setVerTabla] = useState(false)
  const { ref, ancho } = useElementSize<HTMLDivElement>()
  const listo = !cargando && !error && !vacio

  return (
    <section
      aria-labelledby={tituloId}
      aria-describedby={resumen ? resumenId : undefined}
      className={cn('flex flex-col gap-4 rounded-xl border border-line bg-card p-5', className)}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 id={tituloId} className="text-[16px] font-semibold text-ink-900">{titulo}</h2>
            {ayudaTema && ayudaTexto && <AyudaInfo tema={ayudaTema} texto={ayudaTexto} />}
          </div>
          {descripcion && <p className="mt-0.5 text-[13px] text-ink-500">{descripcion}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {acciones}
          {tabla && listo && (
            <button
              type="button"
              aria-pressed={verTabla}
              onClick={() => setVerTabla((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-medium text-ink-700 transition-[background-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-out-strong)] hover:bg-surface active:scale-[0.97]"
            >
              {verTabla ? <LineChart className="h-4 w-4" aria-hidden="true" /> : <Table2 className="h-4 w-4" aria-hidden="true" />}
              {verTabla ? 'Ver gráfico' : 'Ver tabla'}
            </button>
          )}
        </div>
      </header>

      {resumen && <p id={resumenId} className="sr-only">{resumen}</p>}

      <div ref={ref} className="min-w-0">
        {cargando ? (
          <ChartSkeleton alto={alto} />
        ) : error ? (
          <div
            role="alert"
            className="grid place-items-center gap-3 rounded-lg border border-dashed border-line px-4 text-center"
            style={{ minHeight: alto }}
          >
            <p className="max-w-[44ch] text-[14px] text-ink-700">{error}</p>
            {onReintentar && (
              <button
                type="button"
                onClick={onReintentar}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out-strong)] active:scale-[0.97]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reintentar
              </button>
            )}
          </div>
        ) : vacio ? (
          <div
            role="status"
            className="grid place-items-center rounded-lg border border-dashed border-line px-4"
            style={{ minHeight: alto }}
          >
            <p className="max-w-[44ch] text-center text-[14px] text-ink-500">{mensajeVacio}</p>
          </div>
        ) : verTabla && tabla ? (
          <div className="overflow-x-auto">{tabla}</div>
        ) : (
          ancho > 0 && children({ ancho, alto })
        )}
      </div>

      {listo && !verTabla && <Legend items={leyenda} />}
    </section>
  )
}
