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
    ...(dto.numero_licencia ? { numeroLicencia: dto.numero_licencia } : {}),
    ...(dto.entidad_emisora ? { entidadEmisora: dto.entidad_emisora } : {}),
    credencialPresente: dto.credencial_presente,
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
    especialidadIds: dto.especialidades.map((item) => item.especialidad_id),
    especialidadPrincipalId: dto.especialidades.find((item) => item.es_principal)?.especialidad_id ?? '',
    calificacionPromedio: 0,
    cantidadResenas: 0,
    especialidades: dto.especialidades.map((item) => ({
      especialidadId: item.especialidad_id,
      nombre: item.nombre,
      catalogoActivo: item.activo_catalogo,
      esPrincipal: item.es_principal,
      aniosExperiencia: item.anios_experiencia,
      activo: true,
    })),
  }
}
