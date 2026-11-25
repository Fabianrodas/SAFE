import { useEffect } from 'react'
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
      />
    )
  }

  const colaboradorPerfil = mapOwnCollaboratorProfile(ownProfile.profile)
  const serviciosPropios = ownServices.services.filter(isReservableService).map(mapOwnService)
  const horariosPropios = ownProfile.profile.horarios_disponibilidad.map(mapOwnSchedule)

  return (
    <section className="flex flex-col gap-4.5">
      <div className="flex items-center justify-between gap-3">
        <Migas etiqueta="Mi perfil" actual="Vista previa" to="/app/perfil" />
      </div>
      <PerfilProfesionalContenido
        profesional={colaboradorPerfil}
        especialidadesPublicas={ownProfile.profile.especialidades.filter((item) => item.activo_catalogo).map((item) => ({
          id: item.especialidad_id, codigo: item.codigo, nombre: item.nombre, categoria: item.categoria ?? '',
        }))}
        servicios={serviciosPropios}
        horarios={horariosPropios}
        resenas={ownReviews.reviews}
        modo="vista-previa"
      />
    </section>
  )
}
