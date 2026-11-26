import { useSyncExternalStore } from 'react'

/**
 * Estado del modo Tour en la pestaña actual (sessionStorage): si la persona está explorando,
 * si la tarjeta del recorrido está abierta o minimizada y qué módulos ya vio.
 * Así el Tour no depende de que cada URL lleve `?tour=1` y no se pierde al navegar.
 */
type EstadoExploracion = { explorando: boolean; panel: 'abierto' | 'minimizado'; vistos: string[] }

const CLAVE = 'safe.portal.tour-exploracion'
const EVENTO = 'safe:tour-exploracion'
const INICIAL: EstadoExploracion = { explorando: false, panel: 'abierto', vistos: [] }

let cache: { raw: string | null; valor: EstadoExploracion } = { raw: null, valor: INICIAL }

function leer(): EstadoExploracion {
  let raw: string | null = null
  try { raw = sessionStorage.getItem(CLAVE) } catch { /* almacenamiento bloqueado: estado inicial */ }
  if (raw === cache.raw) return cache.valor
  let valor = INICIAL
  try { if (raw) valor = { ...INICIAL, ...(JSON.parse(raw) as Partial<EstadoExploracion>) } } catch { valor = INICIAL }
  cache = { raw, valor }
  return valor
}

function escribir(cambio: Partial<EstadoExploracion>) {
  const siguiente = { ...leer(), ...cambio }
  try { sessionStorage.setItem(CLAVE, JSON.stringify(siguiente)) } catch { /* sin almacenamiento: solo memoria */ }
  cache = { raw: JSON.stringify(siguiente), valor: siguiente }
  window.dispatchEvent(new Event(EVENTO))
}

function suscribir(aviso: () => void) {
  window.addEventListener(EVENTO, aviso)
  return () => window.removeEventListener(EVENTO, aviso)
}

export function useExploracionTour() {
  const estado = useSyncExternalStore(suscribir, leer, () => INICIAL)
  return {
    ...estado,
    activar: (panel: EstadoExploracion['panel'] = 'abierto') => escribir({ explorando: true, panel }),
    salir: () => escribir({ explorando: false, panel: 'abierto', vistos: [] }),
    abrirPanel: () => escribir({ panel: 'abierto' }),
    minimizarPanel: () => escribir({ panel: 'minimizado' }),
    marcarVisto: (path: string) => {
      const actual = leer()
      if (!actual.vistos.includes(path)) escribir({ vistos: [...actual.vistos, path] })
    },
  }
}

/** Lectura puntual (sin suscripción), para decisiones de ruteo. */
export function explorandoTour(): boolean {
  return leer().explorando
}
