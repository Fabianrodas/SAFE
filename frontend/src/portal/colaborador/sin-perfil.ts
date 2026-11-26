import { ApiRequestError } from '@/api/client'

/** Código que devuelve el backend cuando la cuenta Colaborador aún no tiene un perfil activo y aprobado. */
export const CODIGO_SIN_PERFIL = 'COLLABORATOR_PROFILE_UNAVAILABLE'

/** La cuenta no tiene perfil profesional activo: no es un error, es el estado inicial de la cuenta. */
export function esSinPerfil(causa: unknown): boolean {
  if (causa instanceof ApiRequestError) return causa.code === CODIGO_SIN_PERFIL
  return typeof causa === 'object' && causa !== null && 'code' in causa
    && (causa as { code?: unknown }).code === CODIGO_SIN_PERFIL
}
