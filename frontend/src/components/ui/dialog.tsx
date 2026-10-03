import { useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useOverlay } from '@/components/ui/overlay/useOverlay'

/** Diálogo modal del portal: fondo difuminado, tarjeta centrada, título y botón Cerrar. */
export function Dialog({
  open,
  onClose,
  title,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  className?: string
  children: ReactNode
}) {
  const { dialogRef, titleRef } = useOverlay<HTMLDivElement>(open, onClose)
  const titleId = useId()

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="animate-safe-fade-in absolute inset-0 bg-navy-900/65 backdrop-blur-sm"
        aria-hidden="true"
        onMouseDown={(event) => {
          event.preventDefault()
          onClose()
        }}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'animate-safe-pop-in relative w-full rounded-2xl border border-line/70 bg-card p-5 shadow-[var(--shadow-float)]',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 ref={titleRef} id={titleId} tabIndex={-1} className="text-lg font-semibold text-ink-900 outline-none">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900"
            aria-label="Cerrar"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
