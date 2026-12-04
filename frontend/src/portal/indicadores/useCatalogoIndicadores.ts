import { useEffect, useState } from 'react'
import {
  getCompanyFinancialIndicatorCatalog,
  type CompanyFinancialIndicatorCatalogItem,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { listarIndicadores, umbralesIndicador } from '@/portal/financiero/calculo'
import { DESCRIPCION_INDICADOR } from './descripciones'

const INDICADORES_INICIALES = ['LIQ_01', 'SOL_01', 'REN_04', 'REN_08']

function catalogoDeTour(): CompanyFinancialIndicatorCatalogItem[] {
  return listarIndicadores().map((indicador) => {
    const umbrales = umbralesIndicador(indicador.codigo)
    return {
      codigo: indicador.codigo,
      factor: indicador.factor,
      nombre: indicador.nombre,
      descripcion: DESCRIPCION_INDICADOR[indicador.codigo] ?? null,
      formula: '',
      unidad: indicador.unidad,
      version_formula: '1.0',
      umbral_bueno: umbrales ? String(umbrales.bueno) : null,
      umbral_regular: umbrales ? String(umbrales.regular) : null,
      mejor_si_mayor: umbrales?.mejorSiMayor ?? null,
      es_principal: INDICADORES_INICIALES.includes(indicador.codigo),
    }
  })
}

export function useCatalogoIndicadores() {
  const {
    empresaActiva,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
  } = usePortalData()
  const [resultado, setResultado] = useState<{
    companyId: string
    indicadores: CompanyFinancialIndicatorCatalogItem[]
    error: boolean
  } | null>(null)
  const [retry, setRetry] = useState(0)
  const habilitado = !isReadOnlyTour && !companyContextLoading && !companyContextUnavailable

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    getCompanyFinancialIndicatorCatalog(empresaActiva.id)
      .then((catalogo) => {
        if (vigente) {
          setResultado({
            companyId: empresaActiva.id,
            indicadores: catalogo.indicadores,
            error: false,
          })
        }
      })
      .catch(() => {
        if (vigente) setResultado({ companyId: empresaActiva.id, indicadores: [], error: true })
      })
    return () => { vigente = false }
  }, [habilitado, empresaActiva.id, retry])

  if (isReadOnlyTour) {
    return {
      indicadores: catalogoDeTour(),
      cargando: false,
      error: false,
      reintentar: () => undefined,
    }
  }

  const actual = resultado?.companyId === empresaActiva.id ? resultado : null
  return {
    indicadores: actual?.indicadores ?? [],
    cargando: habilitado && actual === null,
    error: actual?.error ?? false,
    reintentar: () => setRetry((count) => count + 1),
  }
}
