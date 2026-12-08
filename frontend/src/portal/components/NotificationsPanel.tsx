import { useNavigate } from 'react-router-dom'
import type { Tono } from '@/portal/types'
import { TONE_DOT_CLASSES } from '@/portal/tone'

export type PanelItem = {
  id: string
  titulo: string
  mensaje: string
  fecha: string
  tono: Tono
  /** Ruta interna a la que lleva el aviso; se conserva aunque ya esté leído. */
  destino?: string
  /** Solo en avisos sin leer: marca como leído sin navegar. */
  onSelect?: () => void | Promise<void>
  /** Prepara el contexto del destino antes de navegar (p. ej., activar la empresa del aviso). */
  prepararApertura?: () => Promise<void>
}

/** Solo rutas internas del portal: un destino externo o malformado no se abre. */
export function destinoInterno(destino: string | undefined): string | null {
  return destino && destino.startsWith('/app/') && !destino.startsWith('//') ? destino : null
}

export function NotificationsPanel({
  title,
  items,
  emptyMessage,
  onClose,
  onNavigate,
  isLoading = false,
  error = null,
  onRetry,
  onLoadMore,
}: {
  title: string
  items: PanelItem[]
  emptyMessage: string
  onClose: () => void
  onNavigate: () => void
  isLoading?: boolean
  error?: string | null
  onRetry?: () => void
  /** Si existe, hay más avisos antiguos por cargar. */
  onLoadMore?: () => void
}) {
  const navigate = useNavigate()
  const abrir = async (item: PanelItem) => {
    const destino = destinoInterno(item.destino)
    if (destino) {
      // Primero se prepara la apertura (p. ej. cambiar a la empresa del aviso): si falla,
      // el aviso no se marca como leído porque el usuario no llegó a verlo.
      try {
        await item.prepararApertura?.()
      } catch {
        return
      }
      await Promise.resolve(item.onSelect?.())
      onClose()
      navigate(destino)
    } else {
      await Promise.resolve(item.onSelect?.())
      onNavigate()
    }
  }
  return (
    <div
      role="menu"
      className="animate-safe-fade-in absolute right-0 top-[calc(100%+8px)] z-30 w-[340px] max-w-[calc(100vw-28px)] rounded-xl border border-line bg-card shadow-[var(--shadow-float)]"
    >
      <div className="flex items-center justify-between gap-2.5 border-b border-line/70 px-3.5 py-3">
        <strong className="text-[13.5px]">{title}</strong>
        <button
          type="button"
          onClick={onClose}
          className="text-[12.5px] font-semibold text-navy-500 hover:text-navy-600"
        >
          Cerrar
        </button>
      </div>
      <div className="max-h-80 overflow-auto">
        {isLoading && <p role="status" className="px-3.5 py-5 text-center text-[13px] text-ink-500">Cargando notificaciones…</p>}
        {error && (
          <div role="alert" className="flex flex-col items-center gap-2.5 px-3.5 py-5 text-center">
            <span className="text-[13px] text-destructive">{error}</span>
            {onRetry && <button type="button" onClick={onRetry} className="text-[12.5px] font-semibold text-navy-600 hover:underline">Reintentar</button>}
          </div>
        )}
        {!isLoading && !error && items.length === 0 && (
          <p className="px-3.5 py-5 text-center text-[13px] leading-relaxed text-ink-500">{emptyMessage}</p>
        )}
        {items.map((item) => (
          <div key={item.id} className="flex items-stretch border-b border-line/70 last:border-b-0">
            <button
              type="button"
              onClick={() => void abrir(item)}
              className="block min-w-0 flex-1 px-3.5 py-2.5 text-left hover:bg-surface"
            >
              <div className="flex items-center gap-2">
                <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${TONE_DOT_CLASSES[item.tono]}`} aria-hidden="true" />
                <span className="text-[13px] font-semibold text-ink-900">{item.titulo}</span>
                <span className="ml-auto whitespace-nowrap text-[11px] text-ink-500">{item.fecha}</span>
              </div>
              <p className="mt-1 pl-[15px] text-[12.5px] leading-relaxed text-ink-700">{item.mensaje}</p>
              {destinoInterno(item.destino) && (
                <span className="mt-1 block pl-[15px] text-[12px] font-semibold text-navy-600">Abrir</span>
              )}
            </button>
            {item.onSelect && (
              <button
                type="button"
                onClick={() => void item.onSelect?.()}
                aria-label={`Marcar como leída: ${item.titulo}`}
                title="Marcar como leída"
                className="shrink-0 px-3 text-[11.5px] font-semibold text-ink-700 hover:bg-surface"
              >
                Leída
              </button>
            )}
          </div>
        ))}
        {onLoadMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="block min-h-11 w-full border-t border-line/70 text-center text-[12.5px] font-semibold text-navy-600 hover:bg-surface"
          >
            Cargar avisos anteriores
          </button>
        )}
      </div>
      {items.length > 0 && (
        <button
          type="button"
          onClick={onNavigate}
          className="block min-h-11 w-full rounded-b-xl border-t border-line/70 px-3.5 text-center text-[12.5px] font-semibold text-navy-600 hover:bg-surface"
        >
          Ver todas
        </button>
      )}
    </div>
  )
}
