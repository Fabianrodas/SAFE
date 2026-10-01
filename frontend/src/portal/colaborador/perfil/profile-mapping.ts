import type { CollaboratorProfileDto } from '@/api/public'
import type { ColaboradorMarketplace } from '@/portal/types'

export function mapOwnCollaboratorProfile(dto: CollaboratorProfileDto): ColaboradorMarketplace {
  return {
    id: dto.id,
    nombres: dto.nombres,
    apellidos: dto.apellidos,
    areaEspecializacion: dto.area_especializacion,
    profesion: dto.profesion,
    ...(dto.trabajo_actual ? { trabajoActual: dto.trabajo_actual } : {}),
    descripcionProfesional: dto.descripcion_profesional,
    modalidadAtencion: dto.modalidad_atencion,
    paisAtencion: dto.pais_atencion ?? '',
    ciudadAtencion: dto.ciudad_atencion ?? '',
    zonaHoraria: dto.zona_horaria,
    tarifaReferencial: Number(dto.tarifa_referencial ?? 0),
    aniosExperiencia: dto.anios_experiencia ?? 0,
    cvPresente: dto.cv_presente,
    cvVisible: dto.cv_visible,
    estadoDisponibilidad: dto.estado_disponibilidad,
    visibleMarketplace: false,
    estado: 'ACTIVO',
    especialidadIds: [],
    especialidadPrincipalId: '',
    calificacionPromedio: 0,
    cantidadResenas: 0,
    especialidades: [],
  }
}
