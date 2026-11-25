import { useLayoutEffect, useRef, useState } from 'react'

/** Ancho usado cuando el entorno no puede medir (tests en jsdom, SSR). */
const ANCHO_SIN_MEDIDA = 640

/**
 * Mide el ancho de un contenedor y se actualiza cuando cambia.
 * Los gráficos dibujan en píxeles reales: nada de `preserveAspectRatio="none"`,
 * que deformaba las líneas al cambiar el ancho (H1).
 */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [ancho, setAncho] = useState(0)

  useLayoutEffect(() => {
    const nodo = ref.current
    if (!nodo) return
    if (typeof ResizeObserver === 'undefined') {
      setAncho(nodo.clientWidth || ANCHO_SIN_MEDIDA)
      return
    }
    const observador = new ResizeObserver(([entrada]) => {
      const medido = Math.floor(entrada?.contentRect.width ?? 0)
      setAncho((previo) => (previo === medido ? previo : medido))
    })
    observador.observe(nodo)
    setAncho(Math.floor(nodo.getBoundingClientRect().width) || ANCHO_SIN_MEDIDA)
    return () => observador.disconnect()
  }, [])

  return { ref, ancho }
}
