import { useState } from 'react'
import { X } from 'lucide-react'
import { useAccessibleDialog } from '@/portal/plan/useAccessibleDialog'
import type { VideoTutorial } from '@/portal/types'
import { resolveVideoPlayback } from './videoPlayback'

export function VideoModal({
  tutorial,
  onCerrar,
}: {
  tutorial: VideoTutorial | null
  onCerrar: () => void
}) {
  const abierto = tutorial !== null
  const [failedTutorialId, setFailedTutorialId] = useState<string | null>(null)
  const { dialogRef, titleRef } = useAccessibleDialog(abierto, onCerrar)

  if (!abierto) return null

  const playback = tutorial?.recurso_disponible && tutorial.url_video
    ? resolveVideoPlayback(tutorial.url_video)
    : null
  const playbackFailed = tutorial?.id === failedTutorialId
  const fallbackUrl = playback?.externalUrl

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="animate-safe-fade-in absolute inset-0 bg-navy-900/70 backdrop-blur-sm"
        aria-hidden="true"
        onMouseDown={(event) => {
          event.preventDefault()
          onCerrar()
        }}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-modal-title"
        className="animate-safe-pop-in relative w-full max-w-[720px] overflow-hidden rounded-2xl border border-line/70 bg-card shadow-[var(--shadow-float)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4.5 py-3.5">
          <h2 ref={titleRef} id="video-modal-title" tabIndex={-1} className="text-base font-semibold text-ink-900 outline-none">
            {tutorial?.titulo}
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line text-ink-700 transition-colors hover:bg-surface"
            aria-label="Cerrar"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid aspect-video w-full place-items-center bg-surface">
          {playback && !playbackFailed && playback.kind === 'embed' ? (
            <iframe
              className="h-full w-full"
              title={`Video de ${playback.provider}: ${tutorial.titulo}`}
              src={playback.src}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : null}
          {playback && !playbackFailed && playback.kind === 'file' ? (
            <video
              aria-label="Reproductor de video"
              className="h-full w-full"
              controls
              playsInline
              src={playback.src}
              onError={() => setFailedTutorialId(tutorial.id)}
            >
              Tu navegador no pudo reproducir este video.
            </video>
          ) : null}
          {(!playback || playback.kind === 'external' || playbackFailed) ? (
            <div className="flex max-w-[82%] flex-col items-center gap-3 text-center">
              <p role="status" className="text-sm text-ink-700">
                {!tutorial?.recurso_disponible || !tutorial.url_video
                  ? 'Este tutorial todavía no tiene un video disponible. Inténtalo más tarde.'
                  : !playback
                    ? 'Este enlace no está disponible para reproducirlo.'
                    : playbackFailed
                      ? 'No pudimos reproducir este video. Puedes abrirlo en otra pestaña.'
                      : 'Este enlace no se puede reproducir aquí. Puedes abrirlo en otra pestaña.'}
              </p>
              {fallbackUrl ? <a
                href={fallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold text-ink-800 hover:bg-card"
              >Abrir video en otra pestaña</a> : null}
            </div>
          ) : null}
        </div>
        {playback?.kind === 'embed' && !playbackFailed ? <div className="border-t border-line-soft px-4 py-3">
          <a href={playback.externalUrl} target="_blank" rel="noopener noreferrer"
            className="text-sm font-semibold text-navy-600 hover:text-navy-700">
            Abrir en {playback.provider}
          </a>
        </div> : null}
      </div>
    </div>
  )
}
