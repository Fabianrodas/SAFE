import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { RangeTabs } from '@/portal/viz'
import { VISTAS, type Nota, type Vista } from './periodos'

const AYUDA_VISTA = 'Mes muestra un solo mes. YTD suma desde enero hasta ese mes. MAT suma los últimos 12 meses. Las tres se comparan con las mismas fechas del año anterior.'

/** Selector Mes · YTD · MAT con una sola línea que dice qué se compara o qué falta. */
export function BarraVista({ vista, onCambio, nota, error, onReintentar }: {
  vista: Vista
  onCambio: (vista: Vista) => void
  nota?: Nota | null
  error?: boolean
  onReintentar?: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
      <div className="flex items-center gap-1.5">
        <div className="inline-flex rounded-lg border border-line">
          <RangeTabs etiqueta="Vista de los datos" opciones={VISTAS} valor={vista} onCambio={onCambio} />
        </div>
        <AyudaInfo tema="Mes, YTD y MAT" texto={AYUDA_VISTA} />
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-destructive">
          No pudimos calcular la comparación.{' '}
          <button type="button" onClick={onReintentar} className="font-semibold underline">Reintentar comparación</button>
        </p>
      ) : nota && (
        <p aria-live="polite" className={`min-w-0 text-[13px] ${nota.tono === 'aviso' ? 'font-medium text-amber-deep dark:text-amber-brand' : 'text-ink-700'}`}>
          {nota.texto}
        </p>
      )}
    </div>
  )
}
