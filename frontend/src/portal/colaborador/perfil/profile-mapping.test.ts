import { describe, expect, it } from 'vitest'
import type { CollaboratorProfileDto } from '@/api/public'
import { mapOwnCollaboratorProfile } from './profile-mapping'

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
  })
})
