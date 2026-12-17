import { getCompanyFinancialPeriodView } from '@/api/public'
import { useConsultaEmpresa } from '@/portal/useConsultaEmpresa'
import type { Vista } from './periodos'

function cargar(empresaId: string, vista: string, periodos: string) {
  const [corte, referencia] = periodos.split('|')
  return getCompanyFinancialPeriodView(empresaId, vista as Vista, corte!, referencia || undefined)
}

/** Acumulado que termina en `corte` y su comparación (por defecto, un año antes). */
export function useVistaFinanciera(
  habilitada: boolean,
  empresaId: string,
  vista: Vista,
  corte: string | null | undefined,
  referencia?: string,
) {
  return useConsultaEmpresa(habilitada && Boolean(corte), cargar, empresaId, vista, `${corte ?? ''}|${referencia ?? ''}`)
}
