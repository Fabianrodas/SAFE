import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Eye, PencilLine } from 'lucide-react'
import { PerfilProfesionalContenido } from '@/portal/marketplace/PerfilProfesionalContenido'
import { mapOwnCollaboratorProfile, mapOwnSchedule } from './profile-mapping'
import { useOwnCollaboratorProfile } from './use-own-collaborator-profile'
import { OwnCollaboratorProfileState } from './OwnCollaboratorProfileState'
import { useOwnCollaboratorServices } from './use-own-collaborator-services'
import { isReservableService, mapOwnService } from './service-mapping'
import { useOwnCollaboratorReviews } from './use-own-collaborator-reviews'
import { Migas } from '@/portal/components/Migas'

export function VistaPreviaPerfilScreen() {
  const ownProfile = useOwnCollaboratorProfile()
  const ownServices = useOwnCollaboratorServices(true, 1, true)
  const ownReviews = useOwnCollaboratorReviews(ownProfile.profile?.id ?? null)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  if (
    ownProfile.isLoading || ownProfile.error || !ownProfile.profile ||
    ownServices.isLoading || ownServices.error || ownReviews.isLoading || ownReviews.error
  ) {
    return (
      <OwnCollaboratorProfileState
        loading={ownProfile.isLoading || ownServices.isLoading || ownReviews.isLoading}
        error={ownProfile.error ?? ownServices.error ?? ownReviews.error ?? (ownProfile.profile ? null : 'No encontramos tu perfil profesional.')}
        onRetry={() => { ownProfile.reload(); ownServices.reload(); ownReviews.reload() }}
        sinPerfil={ownProfile.sinPerfil}
        titulo="Vista previa del perfil"
      />
    )
  }

  const resenas = ownReviews.reviews
  // El perfil propio no trae el promedio: se calcula con las reseñas publicadas, como lo ven las empresas.
  const colaboradorPerfil = {
    ...mapOwnCollaboratorProfile(ownProfile.profile),
    calificacionPromedio: resenas.length
      ? resenas.reduce((suma, resena) => suma + resena.calificacion, 0) / resenas.length
      : 0,
    cantidadResenas: resenas.length,
  }
  const serviciosPropios = ownServices.services.filter(isReservableService).map(mapOwnService)
  const horariosPropios = ownProfile.profile.horarios_disponibilidad.map(mapOwnSchedule)

  return (
    <section className="flex flex-col gap-4.5">
      <Migas etiqueta="Mi perfil" actual="Vista previa" to="/app/perfil" />
      <div
        role="note"
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-navy-500/25 bg-navy-500/8 px-4 py-3"
      >
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-navy-500/15 text-navy-600 dark:text-navy-100">
          <Eye className="size-4.5" />
        </span>
        <p className="min-w-[14rem] flex-1 text-[13.5px] text-ink-700">
          <span className="font-semibold text-ink-900">Así ven tu perfil las empresas en el Marketplace.</span>{' '}
          Revisa que tu descripción, servicios y horarios estén al día.
        </p>
        <Link
          to="/app/perfil/editar"
          className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-navy-600 sm:w-auto px-3.5 text-[13px] font-semibold text-white hover:bg-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          <PencilLine className="size-4" aria-hidden="true" />
          Editar perfil
        </Link>
      </div>
      <PerfilProfesionalContenido
        profesional={colaboradorPerfil}
        especialidadesPublicas={ownProfile.profile.especialidades.filter((item) => item.activo_catalogo).map((item) => ({
          id: item.especialidad_id, codigo: item.codigo, nombre: item.nombre, categoria: item.categoria ?? '',
        }))}
        servicios={serviciosPropios}
        horarios={horariosPropios}
        resenas={resenas}
        modo="vista-previa"
      />
    </section>
  )
}
