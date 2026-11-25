import { useEffect } from 'react'
import { getAccountPreferences } from '@/api/public'
import { usePortalData } from './PortalDataContext'

/** true cuando el usuario tiene activo el modo guiado (Configuración → Preferencias). */
export function useModoGuiado(): boolean {
  return usePortalData().preferencias?.modoGuiado ?? false
}

/**
 * Trae la preferencia guardada al entrar al portal, para que las ayudas respeten
 * el modo guiado sin tener que visitar Configuración primero.
 */
export function useSincronizarModoGuiado(): void {
  const { isReadOnlyTour, actualizarPreferencia } = usePortalData()
  useEffect(() => {
    if (isReadOnlyTour) return
    let vigente = true
    getAccountPreferences()
      .then((valor) => { if (vigente) actualizarPreferencia('modoGuiado', valor.modo_guiado) })
      .catch(() => { /* sin conexión: se mantiene la preferencia local */ })
    return () => { vigente = false }
    // actualizarPreferencia cambia de identidad en cada render del contexto; basta con una carga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReadOnlyTour])
}
