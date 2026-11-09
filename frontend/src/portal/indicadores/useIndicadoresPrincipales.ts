import { useCallback, useEffect, useState } from 'react'
import { getMainIndicators, saveMainIndicators } from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'

export const DEFAULT_INDICADORES_PRINCIPALES = ['LIQ_01', 'SOL_01', 'REN_04', 'REN_08']

/** Los cuatro indicadores principales de la empresa activa, guardados en el servidor. */
export function useIndicadoresPrincipales() {
  const {
    empresaActiva,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
    indicadoresPrincipales,
  } = usePortalData()
  const habilitado = !isReadOnlyTour && !companyContextLoading && !companyContextUnavailable
  const [estado, setEstado] = useState<{ empresaId: string; codigos: string[]; error: boolean } | null>(null)

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    getMainIndicators(empresaActiva.id)
      .then((codigos) => { if (vigente) setEstado({ empresaId: empresaActiva.id, codigos, error: false }) })
      .catch(() => { if (vigente) setEstado({ empresaId: empresaActiva.id, codigos: [], error: true }) })
    return () => { vigente = false }
  }, [habilitado, empresaActiva.id])

  const guardar = useCallback(async (codigos: string[]) => {
    const guardados = await saveMainIndicators(empresaActiva.id, codigos)
    setEstado({ empresaId: empresaActiva.id, codigos: guardados, error: false })
  }, [empresaActiva.id])

  if (isReadOnlyTour) {
    return {
      codigos: indicadoresPrincipales[empresaActiva.id] ?? DEFAULT_INDICADORES_PRINCIPALES,
      cargando: false,
      error: false,
      soloLectura: true,
      guardar,
    }
  }
  const actual = estado?.empresaId === empresaActiva.id ? estado : null
  return {
    codigos: actual && actual.codigos.length ? actual.codigos : DEFAULT_INDICADORES_PRINCIPALES,
    cargando: habilitado && actual === null,
    error: actual?.error ?? false,
    soloLectura: false,
    guardar,
  }
}
