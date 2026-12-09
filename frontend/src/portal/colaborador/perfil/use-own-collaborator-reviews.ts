import { useCallback, useEffect, useState } from 'react'
import { getMarketplaceProfessionalReviews } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import type { ResenaColaborador } from '@/portal/types'
import { loadPagesInBatches } from './load-pages'

const PAGE_SIZE = 24

function mapReview(
  review: Awaited<ReturnType<typeof getMarketplaceProfessionalReviews>>['items'][number],
  collaboratorId: string,
): ResenaColaborador {
  return {
    id: review.id,
    colaboradorId: collaboratorId,
    autorEmpresa: review.autor_empresa,
    calificacion: review.calificacion,
    comentario: review.comentario,
    fecha: review.fecha,
    estado: 'PUBLICADA',
  }
}

export function useOwnCollaboratorReviews(collaboratorProfileId: string | null) {
  const { user } = useAuth()
  const userId = user?.role === 'COLABORADOR' ? user.userId : null
  const [version, setVersion] = useState(0)
  const key = userId && collaboratorProfileId
    ? `${userId}:${collaboratorProfileId}:${version}`
    : null
  const [loaded, setLoaded] = useState<{
    key: string
    reviews: ResenaColaborador[] | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!key || !collaboratorProfileId) return
    let current = true

    const load = async () => {
      const first = await getMarketplaceProfessionalReviews(collaboratorProfileId, {
        orden: 'RECIENTES', page: 1, pageSize: PAGE_SIZE,
      })
      const reviews = [...first.items]
      const remainingPages = Array.from(
        { length: Math.max(0, first.total_pages - 1) },
        (_, index) => index + 2,
      )
      const remaining = await loadPagesInBatches(
        remainingPages,
        (page) => getMarketplaceProfessionalReviews(collaboratorProfileId, {
          orden: 'RECIENTES', page, pageSize: PAGE_SIZE,
        }),
        () => current,
      )
      if (!current) return null
      reviews.push(...remaining.flatMap((result) => result.items))
      return reviews.map((review) => mapReview(review, collaboratorProfileId))
    }

    load()
      .then((reviews) => {
        if (current && reviews) setLoaded({ key, reviews, error: null })
      })
      .catch((cause: unknown) => {
        if (current) {
          setLoaded({
            key,
            reviews: null,
            error: cause instanceof Error ? cause.message : 'No se pudieron cargar tus reseñas.',
          })
        }
      })

    return () => { current = false }
  }, [key, collaboratorProfileId])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  const current = key !== null && loaded?.key === key ? loaded : null
  return {
    reviews: current?.reviews ?? [],
    isLoading: user === null || (key !== null && current === null),
    error: current?.error ?? null,
    reload,
  }
}
