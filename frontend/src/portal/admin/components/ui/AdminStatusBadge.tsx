import { cn } from '@/lib/utils'
import { getAdminStatusTone } from '@/portal/admin/lib/status-tone'
import type { Tone } from '@/portal/admin/types'

export function AdminStatusBadge({ status, tone }: { status: string; tone?: Tone }) {
  return <span className={cn('admin-status-badge', `admin-status-badge--${tone ?? getAdminStatusTone(status)}`)}>{status.replace(/_/g, ' ')}</span>
}
