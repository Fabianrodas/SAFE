import { Link, useNavigate } from 'react-router-dom'
import { destinoInterno, type PanelItem } from './NotificationsPanel'
import { TONE_DOT_CLASSES } from '@/portal/tone'
import { Migas } from '@/portal/components/Migas'

export function AlertsNotificationsScreen({
  titulo,
  descripcion,
  items,
  emptyMessage,
  isLoading = false,
  error = null,
  onRetry,
  onLoadMore,
  loadingMore = false,
}: {
  titulo: string
  descripcion: string
  items: PanelItem[]
  emptyMessage: string
  isLoading?: boolean
  error?: string | null
  onRetry?: () => void
  onLoadMore?: () => void
  loadingMore?: boolean
}) {
  const navigate = useNavigate()

  return (
    <section className="flex flex-col gap-4.5">
      <div>
        <Migas etiqueta="Volver" to={-1} />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">{titulo}</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">{descripcion}</p>
      </div>

      {isLoading && <p role="status" className="rounded-xl border border-dashed border-line py-10 text-center text-[13.5px] text-ink-500">Cargando notificaciones…</p>}
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-4.5">
          <p className="text-[13.5px] text-destructive">{error}</p>
          {onRetry && <button type="button" onClick={onRetry} className="text-[13px] font-semibold text-navy-600 hover:underline">Reintentar</button>}
        </div>
      )}
      {isLoading || error ? null : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line py-10 text-center text-[13.5px] text-ink-500">
          {emptyMessage}
        </p>
      ) : (
        <section className="overflow-hidden rounded-xl border border-line bg-card">
          {items.map((item) => {
            const content = (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT_CLASSES[item.tono]}`} aria-hidden="true" />
                  <span className="text-[14px] font-semibold text-ink-900">{item.titulo}</span>
                  <span className="ml-auto whitespace-nowrap text-[12px] text-ink-500">{item.fecha}</span>
                </div>
                <p className="mt-1.5 pl-4 text-left text-[13px] leading-relaxed text-ink-700">{item.mensaje}</p>
              </>
            )
            const destino = destinoInterno(item.destino)
            return (
              <div key={item.id} className="border-b border-line/70 px-4.5 py-3.5 last:border-b-0">
                {content}
                {(destino || item.onSelect) && (
                  <div className="mt-2 flex flex-wrap gap-2 pl-4">
                    {destino && (
                      <Link
                        to={destino}
                        onClick={(event) => {
                          if (!item.prepararApertura) {
                            void item.onSelect?.()
                            return
                          }
                          // Se marca leído solo si se pudo abrir (p. ej. cambiar a su empresa).
                          event.preventDefault()
                          void item.prepararApertura().then(async () => {
                            await item.onSelect?.()
                            navigate(destino)
                          }, () => undefined)
                        }}
                        className="min-h-9 rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-semibold text-navy-600 hover:bg-surface">
                        Abrir
                      </Link>
                    )}
                    {item.onSelect && (
                      <button type="button" onClick={() => void item.onSelect?.()} className="min-h-9 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold text-ink-700 hover:bg-surface">
                        Marcar como leída
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}
      {onLoadMore && !isLoading && !error && (
        <button type="button" onClick={onLoadMore} disabled={loadingMore} className="min-h-11 self-center rounded-lg border border-line bg-card px-4 text-[13px] font-semibold text-navy-600 hover:bg-surface disabled:opacity-60">
          {loadingMore ? 'Cargando…' : 'Cargar avisos anteriores'}
        </button>
      )}
    </section>
  )
}
