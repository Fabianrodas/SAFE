import { describe, expect, it } from 'vitest'
import type { CollaboratorProfileDto } from '@/api/public'
import { mapOwnCollaboratorProfile, mapOwnSchedule } from './profile-mapping'

describe('mapOwnCollaboratorProfile', () => {
  it('maps only the current collaborator profile into the existing private view model', () => {
    const dto: CollaboratorProfileDto = {
      id: 'collaborator-1',
      nombres: 'Ada',
      apellidos: 'Lovelace',
      correo: 'ada@example.org',
      telefono: null,
      pais: 'Ecuador',
      ciudad: 'Quito',
      area_especializacion: 'Finanzas',
      profesion: 'Contadora',
      trabajo_actual: null,
      numero_licencia: null,
      entidad_emisora: null,
      credencial_presente: true,
      disponibilidad_version: 3,
      horarios_disponibilidad: [{
        id: 'schedule-1', colaborador_id: 'collaborator-1', dia_semana: 1,
        hora_inicio: '09:00:00', hora_fin: '10:00:00', modalidad: null, activo: true,
      }],
      especialidades: [],
      catalogo_especialidades: [],
      descripcion_profesional: 'Asesora a pequeñas empresas.',
      modalidad_atencion: 'VIRTUAL',
      pais_atencion: 'Ecuador',
      ciudad_atencion: 'Quito',
      zona_horaria: 'America/Guayaquil',
      tarifa_referencial: '92.50',
      anios_experiencia: 9,
      cv_presente: true,
      cv_visible: false,
      estado_disponibilidad: 'NO_DISPONIBLE',
    }

    const mapped = mapOwnCollaboratorProfile(dto)

    expect(mapped).toMatchObject({
      id: 'collaborator-1',
      nombres: 'Ada',
      apellidos: 'Lovelace',
      profesion: 'Contadora',
      tarifaReferencial: 92.5,
      aniosExperiencia: 9,
      estadoDisponibilidad: 'NO_DISPONIBLE',
      especialidades: [],
      visibleMarketplace: false,
    })
    expect(mapped.cvPresente).toBe(true)
    expect(mapped).not.toHaveProperty('cvUrl')
    expect(mapped).not.toHaveProperty('archivoCredencialUrl')
    expect(mapped).not.toHaveProperty('numeroLicencia')
    expect(mapOwnCollaboratorProfile({ ...dto, anios_experiencia: null }).aniosExperiencia).toBeNull()
    expect(mapOwnSchedule(dto.horarios_disponibilidad[0])).toMatchObject({
      id: 'schedule-1', colaboradorId: 'collaborator-1', horaInicio: '09:00', horaFin: '10:00', modalidad: null,
    })
  })
})
