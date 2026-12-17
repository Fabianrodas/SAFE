import { useCallback, useState } from 'react'
import { VISTAS, type Vista } from './periodos'

const CLAVE = 'safe.portal.vista'

function leer(): Vista {
  try {
    const guardada = localStorage.getItem(CLAVE)
    return VISTAS.find((vista) => vista.id === guardada)?.id ?? 'MES'
  } catch {
    return 'MES'
  }
}

/** Vista elegida (Mes, YTD o MAT); se recuerda en este navegador para todas las pantallas. */
export function useVista(): [Vista, (vista: Vista) => void] {
  const [vista, setVista] = useState<Vista>(leer)
  const cambiar = useCallback((siguiente: Vista) => {
    setVista(siguiente)
    try {
      localStorage.setItem(CLAVE, siguiente)
    } catch {
      // Sin almacenamiento disponible, la elección dura mientras la pantalla esté abierta.
    }
  }, [])
  return [vista, cambiar]
}
