import { useEffect, useRef, type RefObject } from 'react'
import { acquireBodyScrollLock, acquireDialogLayer } from './layers'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  // Reproductores: sin ellos, un video dentro de un modal queda fuera del recorrido con Tab.
  'video[controls]',
  'audio[controls]',
  'iframe',
].join(',')

/**
 * Comportamiento modal compartido: foco inicial en el título, trampa de Tab, Escape
 * (solo si este overlay es la capa superior), bloqueo de scroll con contador y foco
 * devuelto al cerrar. `onClose` se lee desde una ref; si el cierre debe bloquearse
 * (por ejemplo, durante un envío), la guarda va dentro de `onClose`.
 */
export function useOverlay<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose: () => void,
): { dialogRef: RefObject<T>; titleRef: RefObject<HTMLHeadingElement> } {
  const dialogRef = useRef<T>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return

    const focoAnterior = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const liberarScroll = acquireBodyScrollLock()
    const capa = acquireDialogLayer()
    const frame = window.requestAnimationFrame(() => {
      const activeElement = document.activeElement
      if (!dialogRef.current?.contains(activeElement)) titleRef.current?.focus()
    })

    const manejarTeclado = (event: KeyboardEvent) => {
      // Cubierto por otra capa: no compite con el overlay superior por el foco ni por Escape.
      if (!capa.esTope()) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const dialog = dialogRef.current
      if (!dialog) return

      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (elemento) => !elemento.hasAttribute('disabled') && elemento.getAttribute('aria-hidden') !== 'true',
      )

      if (focusables.length === 0) {
        event.preventDefault()
        titleRef.current?.focus()
        return
      }

      const primero = focusables[0]
      const ultimo = focusables[focusables.length - 1]
      const activo = document.activeElement

      if (event.shiftKey && (activo === primero || activo === titleRef.current || !dialog.contains(activo))) {
        event.preventDefault()
        ultimo.focus()
      } else if (!event.shiftKey && (activo === ultimo || !dialog.contains(activo))) {
        event.preventDefault()
        primero.focus()
      }
    }

    document.addEventListener('keydown', manejarTeclado)

    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', manejarTeclado)
      capa.release()
      liberarScroll()
      if (focoAnterior?.isConnected) focoAnterior.focus()
    }
  }, [open])

  return { dialogRef, titleRef }
}
