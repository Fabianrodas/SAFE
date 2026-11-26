import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getMyCollaboratorTutorials, getMyTutorials, type TutorialCatalogItem } from '@/api/public'
import type { VideoTutorial } from '@/portal/types'
import { CATEGORIAS_TUTORIAL } from './catalogo'
import { TutorialesGrid } from './TutorialesGrid'

export type TutorialCatalogAudience = 'EMPRESA' | 'COLABORADOR'

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—'
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function toVideoTutorial(tutorial: TutorialCatalogItem): VideoTutorial {
  return {
    id: tutorial.id,
    titulo: tutorial.titulo,
    descripcion: tutorial.descripcion,
    categoria: tutorial.categoria,
    duracion: formatDuration(tutorial.duracion_segundos),
    audiencia: tutorial.audiencia,
    url_video: tutorial.url_video,
    url_miniatura: tutorial.url_miniatura,
    recurso_disponible: tutorial.recurso_disponible,
  }
}

export function TutorialesScreen({
  audience = 'EMPRESA',
  description = 'Aprende a usar SAFE con tutoriales prácticos y paso a paso.',
  baseCategories = CATEGORIAS_TUTORIAL,
}: {
  audience?: TutorialCatalogAudience
  description?: string
  baseCategories?: readonly string[]
}) {
  const [tutoriales, setTutoriales] = useState<VideoTutorial[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [loadedAudience, setLoadedAudience] = useState<TutorialCatalogAudience | null>(null)
  const initialLoadStarted = useRef<TutorialCatalogAudience | null>(null)

  const loadTutorials = useCallback(() => (audience === 'COLABORADOR'
    ? getMyCollaboratorTutorials()
    : getMyTutorials())
      .then((items) => setTutoriales(items.map(toVideoTutorial)))
      .catch(() => setError(true)), [audience])

  useEffect(() => {
    if (initialLoadStarted.current === audience) return
    initialLoadStarted.current = audience
    loadTutorials().finally(() => {
      setLoadedAudience(audience)
      setLoading(false)
    })
  }, [audience, loadTutorials])

  const categorias = useMemo(
    () => [...new Set([...baseCategories, ...tutoriales.map((tutorial) => tutorial.categoria)])],
    [baseCategories, tutoriales],
  )

  if (loading || loadedAudience !== audience) {
    return (
      <div role="status" className="flex flex-col gap-4.5">
        <span className="sr-only">Cargando tutoriales…</span>
        <div aria-hidden="true" className="h-8 w-56 animate-pulse rounded-lg bg-surface" />
        <div aria-hidden="true" className="h-11 max-w-[520px] animate-pulse rounded-xl bg-surface" />
        <div aria-hidden="true" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <div key={n} className="overflow-hidden rounded-2xl border border-line bg-card">
              <div className="aspect-video animate-pulse bg-surface" />
              <div className="flex flex-col gap-2 p-4">
                <div className="h-4 w-3/4 animate-pulse rounded bg-surface" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }
  if (error) {
    return (
      <section role="alert" className="rounded-xl border border-line bg-card p-6">
        <h1 className="text-xl font-semibold">No pudimos cargar los tutoriales</h1>
        <p className="mt-2 text-sm text-ink-700">Inténtalo de nuevo en unos momentos.</p>
        <Button className="mt-4" onClick={() => {
          setLoading(true)
          setError(false)
          loadTutorials().finally(() => {
            setLoadedAudience(audience)
            setLoading(false)
          })
        }}>Reintentar</Button>
      </section>
    )
  }

  return (
    <TutorialesGrid
      titulo="Video tutoriales"
      descripcion={description}
      categorias={categorias}
      tutoriales={tutoriales}
    />
  )
}
