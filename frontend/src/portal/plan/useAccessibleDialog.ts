import { useOverlay } from '@/components/ui/overlay/useOverlay'

// Reexportación: la lógica vive en useOverlay. Se mantiene para no romper imports existentes.
export function useAccessibleDialog(abierto: boolean, onCerrar: () => void) {
  return useOverlay<HTMLDivElement>(abierto, onCerrar)
}
