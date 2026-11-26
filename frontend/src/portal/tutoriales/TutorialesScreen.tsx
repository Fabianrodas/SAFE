import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getMyCollaboratorTutorials, getMyTutorials, type TutorialCatalogItem } from '@/api/public'
import { Link } from 'react-router-dom'
import { PlayCircle } from 'lucide-react'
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
  // Un colaborador sin perfil recibe 403: no es un fallo que se arregle reintentando.
  const [sinPerfil, setSinPerfil] = useState(false)
  const [loadedAudience, setLoadedAudience] = useState<TutorialCatalogAudience | null>(null)
  const initialLoadStarted = useRef<TutorialCatalogAudience | null>(null)

  const loadTutorials = useCallback(() => (audience === 'COLABORADOR'
    ? getMyCollaboratorTutorials()
    : getMyTutorials())
      .then((items) => setTutoriales(items.map(toVideoTutorial)))
      .catch((causa: unknown) => {
        const codigo = typeof causa === 'object' && causa !== null && 'code' in causa ? (causa as { code?: unknown }).code : null
        if (codigo === 'COLLABORATOR_PROFILE_UNAVAILABLE') setSinPerfil(true)
        else setError(true)
      }), [audience])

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
  if (sinPerfil) {
    return (
      <section className="flex flex-col gap-4.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Video tutoriales</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">{description}</p>
        </div>
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-12 text-center">
          <span aria-hidden="true" className="mb-3 grid size-12 place-items-center rounded-full bg-navy-500/10 text-navy-600 dark:text-navy-100">
            <PlayCircle className="size-6" />
          </span>
          <p className="text-[15px] font-semibold text-ink-900">Los tutoriales se activan con tu perfil profesional</p>
          <p className="mt-1 max-w-md text-[13.5px] text-ink-500">
            Cuando SAFE apruebe tu postulación y tu perfil esté activo, aquí verás los videos para sacarle provecho.
          </p>
          <Link
            to="/postulacion"
            className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white hover:bg-navy-700"
          >
            Ir a mi postulación
          </Link>
        </div>
      </section>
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
