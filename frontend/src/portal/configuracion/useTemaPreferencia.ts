import { useEffect, useState } from 'react'

export type TemaPreferencia = 'claro' | 'oscuro'

const STORAGE_KEY = 'safe.portal.tema'

// El tema oscuro solo debe afectar al portal privado (/app), nunca al sitio publico:
// la clase "dark" se aplica sobre este contenedor, no sobre <html>, para que el resto
// del CSS del portal (ink-*/line/surface) invierta pero el marketing site no.
export const PORTAL_SHELL_ID = 'portal-shell'

function leerTemaGuardado(): TemaPreferencia {
  const guardado = localStorage.getItem(STORAGE_KEY)
  return guardado === 'oscuro' ? 'oscuro' : 'claro'
}

function aplicarTema(tema: TemaPreferencia) {
  document.getElementById(PORTAL_SHELL_ID)?.classList.toggle('dark', tema === 'oscuro')
}

const EVENTO = 'safe:tema'

export function useTemaPreferencia() {
  const [tema, setTemaState] = useState<TemaPreferencia>(() => leerTemaGuardado())

  useEffect(() => {
    aplicarTema(tema)
  }, [tema])

  // Varias instancias (botón de la barra superior, Configuración) comparten el mismo tema.
  useEffect(() => {
    const sincronizar = (e: Event) => setTemaState((e as CustomEvent<TemaPreferencia>).detail)
    window.addEventListener(EVENTO, sincronizar)
    return () => window.removeEventListener(EVENTO, sincronizar)
  }, [])

  const setTema = (siguiente: TemaPreferencia) => {
    setTemaState(siguiente)
    localStorage.setItem(STORAGE_KEY, siguiente)
    window.dispatchEvent(new CustomEvent<TemaPreferencia>(EVENTO, { detail: siguiente }))
  }

  return [tema, setTema] as const
}
