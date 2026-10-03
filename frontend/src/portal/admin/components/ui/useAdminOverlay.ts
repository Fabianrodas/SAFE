import type { RefObject } from 'react'
import { useOverlay } from '@/components/ui/overlay/useOverlay'

// Reexportación: la lógica vive en useOverlay. Se mantiene para no romper imports existentes.
export function useAdminOverlay(open: boolean, onClose: () => void): { dialogRef: RefObject<HTMLElement>; titleRef: RefObject<HTMLHeadingElement> } {
  return useOverlay<HTMLElement>(open, onClose)
}
