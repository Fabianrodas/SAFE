import { CircleAlert, CircleCheck, CircleDot, Clock3, Info, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { etiqueta } from '@/portal/admin/lib/etiquetas'
import { getAdminStatusTone } from '@/portal/admin/lib/status-tone'
import type { Tone } from '@/portal/admin/types'

/** El color nunca va solo: cada tono lleva su ícono. */
const ICONO: Record<Tone, LucideIcon> = {
  success: CircleCheck,
  warning: Clock3,
  danger: CircleAlert,
  info: Info,
  neutral: CircleDot,
}

export function AdminStatusBadge({ status, tone }: { status: string; tone?: Tone }) {
  const tono = tone ?? getAdminStatusTone(status)
  const Icono = ICONO[tono]
  return (
    <span className={cn('admin-status-badge', `admin-status-badge--${tono}`)}>
      <Icono aria-hidden="true" size={13} strokeWidth={2.2} />
      {etiqueta(status)}
    </span>
  )
}
