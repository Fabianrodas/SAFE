import type { LucideIcon } from 'lucide-react'

/** Encabezado de sección con ícono, título y una línea de detalle (Configuración de las tres personas). */
export function EncabezadoSeccion({ id, icono: Icono, titulo, detalle }: { id: string; icono: LucideIcon; titulo: string; detalle: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600 dark:text-navy-100">
        <Icono className="size-4.5" />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-[16px] font-semibold text-ink-900">{titulo}</h2>
        <p className="mt-0.5 text-[13px] text-ink-500">{detalle}</p>
      </div>
    </div>
  )
}
