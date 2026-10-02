import type { CollaboratorServiceDto } from '@/api/public'
import type { ServicioProfesional } from '@/portal/types'

export type OwnedServiceView = Omit<ServicioProfesional, 'modalidad'> & { modalidad: CollaboratorServiceDto['modalidad'] }

export function isReservableService(dto: CollaboratorServiceDto): dto is CollaboratorServiceDto & { modalidad: ServicioProfesional['modalidad'] } {
  return dto.modalidad !== 'AMBAS'
}

export function mapOwnService<T extends CollaboratorServiceDto>(dto: T): Omit<ServicioProfesional, 'modalidad'> & { modalidad: T['modalidad'] } {
  return {
    id: dto.id, colaboradorId: dto.colaborador_id, nombre: dto.nombre,
    descripcion: dto.descripcion ?? '', duracionEstimadaMinutos: dto.duracion_estimada_minutos ?? 0,
    tarifaReferencial: Number(dto.tarifa_referencial), modalidad: dto.modalidad, activo: dto.activo,
  }
}
