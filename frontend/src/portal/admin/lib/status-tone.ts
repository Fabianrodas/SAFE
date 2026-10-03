import type { Tone } from '@/portal/admin/types'

export function getAdminStatusTone(status: string): Tone {
  const normalized = status.toUpperCase()
  if (['ACTIVO', 'ACTIVA', 'PUBLICADO', 'APROBADA', 'APROBADO', 'RESUELTA', 'EXITO', 'VALIDADA', 'VIGENTE', 'DISPONIBLE'].some((value) => normalized.includes(value))) return 'success'
  if (['PENDIENTE', 'PROGRAMADA', 'EN_REVISION', 'REVISADA', 'BORRADOR', 'MEDIA'].some((value) => normalized.includes(value))) return 'warning'
  if (['SUSPENDIDO', 'SUSPENDIDA', 'BLOQUEADO', 'INACTIVO', 'INACTIVA', 'RECHAZADA', 'CRITICA', 'ALTA', 'FALLIDO', 'DEROGADA'].some((value) => normalized.includes(value))) return 'danger'
  if (['ABIERTA', 'OCULTO', 'OCULTA'].some((value) => normalized.includes(value))) return 'info'
  return 'neutral'
}
