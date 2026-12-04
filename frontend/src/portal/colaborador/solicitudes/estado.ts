import type { EstadoSolicitudContacto, Tono } from '@/portal/types'

/** Tono de badge por estado de solicitud, compartido por el historial y el detalle. */
export const ESTADO_TONO: Record<EstadoSolicitudContacto, Tono> = {
  ENVIADA: 'atencion',
  ACEPTADA: 'positivo',
  CONTACTO_LIBERADO: 'positivo',
  FINALIZADA: 'positivo',
  RECHAZADA: 'critico',
  PENDIENTE_PAGO: 'neutro',
  PAGADA: 'neutro',
  CANCELADA: 'critico',
  CADUCADA: 'neutro',
}

/**
 * Etiqueta visible por estado, la misma en tarjeta, detalle e historial.
 * ENVIADA es "Por responder": desde el lado del colaborador es lo que significa.
 */
export const ESTADO_LABEL: Record<EstadoSolicitudContacto, string> = {
  ENVIADA: 'Por responder',
  ACEPTADA: 'Aceptada',
  CONTACTO_LIBERADO: 'Contacto liberado',
  FINALIZADA: 'Finalizada',
  RECHAZADA: 'Rechazada',
  PENDIENTE_PAGO: 'Pendiente de pago',
  PAGADA: 'Pagada',
  CANCELADA: 'Cancelada',
  CADUCADA: 'Venció el plazo',
}

/** Píldora de estado con transparencias de marca: se lee igual en claro y oscuro. */
export const ESTADO_PILL: Record<Tono, string> = {
  positivo: 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
  atencion: 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand',
  critico: 'bg-destructive/12 text-destructive',
  neutro: 'bg-surface text-ink-700',
}

export const ESTADO_PUNTO: Record<Tono, string> = {
  positivo: 'bg-emerald-brand',
  atencion: 'bg-amber-brand',
  critico: 'bg-destructive',
  neutro: 'bg-ink-500',
}

/** Tonos de marca para el avatar de la empresa, estable por id. */
const TONOS_AVATAR = [
  'from-navy-500 to-navy-700',
  'from-emerald-brand to-emerald-deep',
  'from-amber-brand to-amber-deep',
  'from-navy-600 to-emerald-deep',
] as const

export function tonoAvatar(id: string): string {
  let suma = 0
  for (const caracter of id) suma = (suma + caracter.charCodeAt(0)) % 997
  return TONOS_AVATAR[suma % TONOS_AVATAR.length]
}

export function inicialesEmpresa(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}
