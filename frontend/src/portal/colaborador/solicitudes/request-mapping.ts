import type { CollaboratorRequestDto } from '@/api/public'

export type CollaboratorRequest = {
  id: string
  estado: CollaboratorRequestDto['estado']
  fechaPreferida: string
  horaPreferida: string
  descripcion: string
  montoCotizado: string
  createdAt: string
  fechaRespuesta: string | null
  motivoRechazo: string | null
  contactoLiberadoAt: string | null
  conflictoHorario: boolean
  empresa: CollaboratorRequestDto['empresa']
  servicio: CollaboratorRequestDto['servicio']
  cita: {
    id: string
    solicitudContactoId: string
    fechaInicio: string
    fechaFin: string
    zonaHoraria: string
    modalidad: NonNullable<CollaboratorRequestDto['cita']>['modalidad']
    estado: NonNullable<CollaboratorRequestDto['cita']>['estado']
    enlaceReunion: string | null
    ubicacion: string | null
  } | null
}

export function mapCollaboratorRequest(dto: CollaboratorRequestDto): CollaboratorRequest {
  return {
    id: dto.id,
    estado: dto.estado,
    fechaPreferida: dto.fecha_preferida,
    horaPreferida: dto.hora_preferida.slice(0, 5),
    descripcion: dto.descripcion,
    montoCotizado: dto.monto_cotizado,
    createdAt: dto.created_at,
    fechaRespuesta: dto.fecha_respuesta,
    motivoRechazo: dto.motivo_rechazo,
    contactoLiberadoAt: dto.contacto_liberado_at,
    conflictoHorario: dto.conflicto_horario,
    empresa: dto.empresa,
    servicio: dto.servicio,
    cita: dto.cita
      ? {
          id: dto.cita.id,
          solicitudContactoId: dto.id,
          fechaInicio: dto.cita.fecha_inicio,
          fechaFin: dto.cita.fecha_fin,
          zonaHoraria: dto.cita.zona_horaria,
          modalidad: dto.cita.modalidad,
          estado: dto.cita.estado,
          enlaceReunion: dto.cita.enlace_reunion,
          ubicacion: dto.cita.ubicacion,
        }
      : null,
  }
}
