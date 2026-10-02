import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import { RESENAS_COLABORADORES } from '@/portal/marketplace/catalogo'
import { PerfilProfesionalContenido } from '@/portal/marketplace/PerfilProfesionalContenido'
import { mapOwnCollaboratorProfile } from './profile-mapping'
import { useOwnCollaboratorProfile } from './use-own-collaborator-profile'
import { OwnCollaboratorProfileState } from './OwnCollaboratorProfileState'
import { useOwnCollaboratorServices } from './use-own-collaborator-services'
import { isReservableService, mapOwnService } from './service-mapping'

export function VistaPreviaPerfilScreen() {
  const navigate = useNavigate()
  const { horariosColaborador } = usePortalData()
  const ownProfile = useOwnCollaboratorProfile()
  const ownServices = useOwnCollaboratorServices(true, 1, true)
  const resenas = RESENAS_COLABORADORES.filter(
    (r) => r.estado === 'PUBLICADA',
  )

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  if (ownProfile.isLoading || ownProfile.error || !ownProfile.profile || ownServices.isLoading || ownServices.error) {
    return (
      <OwnCollaboratorProfileState
        loading={ownProfile.isLoading || ownServices.isLoading}
        error={ownProfile.error ?? ownServices.error ?? (ownProfile.profile ? null : 'No encontramos tu perfil profesional.')}
        onRetry={() => { ownProfile.reload(); ownServices.reload() }}
      />
    )
  }

  const colaboradorPerfil = mapOwnCollaboratorProfile(ownProfile.profile)
  const serviciosPropios = ownServices.services.filter(isReservableService).map(mapOwnService)
  const horariosPropios = horariosColaborador.filter(
    (horario) => horario.colaboradorId === colaboradorPerfil.id && horario.activo,
  )
  const resenasPropias = resenas.filter((review) => review.colaboradorId === colaboradorPerfil.id)

  return (
    <section className="flex flex-col gap-4.5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/app/perfil')}
          className="flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-navy-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Volver a mi perfil
        </button>
      </div>
      <PerfilProfesionalContenido
        profesional={colaboradorPerfil}
        especialidadesPublicas={ownProfile.profile.especialidades.filter((item) => item.activo_catalogo).map((item) => ({
          id: item.especialidad_id, codigo: item.codigo, nombre: item.nombre, categoria: item.categoria ?? '',
        }))}
        servicios={serviciosPropios}
        horarios={horariosPropios}
        resenas={resenasPropias}
        modo="vista-previa"
      />
    </section>
  )
}
