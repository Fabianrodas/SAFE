import type { SimulationScenarioDetail } from '@/api/public'
import type { RegistroFinanciero } from '@/portal/types'
import { periodoEsElegible } from '@/portal/financiero/formato'

/**
 * Valores con los que arranca el formulario (D65). Son solo sugerencias de la UI:
 * el backend valida rangos y calcula con las fórmulas que configura el Admin.
 */
const SUGERENCIAS: Record<string, Record<string, number>> = {
  CONTRATACION_PERSONAL: {
    numeroContrataciones: 1,
    mesesSimular: 12,
    costoReclutamiento: 300,
    otrosBeneficios: 0,
    ingresoAdicionalEsperado: 0,
    mesesProductividadPlena: 3,
    aporteAsumidoEmpresa: 0,
    decimosAcumulados: 0,
    inicioEnMeses: 1,
    mesesTrabajadosAntes: 0,
  },
  AUMENTO_VENTAS: {
    incrementoPct: 5,
    mesesSimular: 12,
    inversionInicial: 500,
    gastoOperativoAdicional: 0,
  },
}

export function ultimoRegistroVigente(registros: RegistroFinanciero[]): RegistroFinanciero | undefined {
  return [...registros]
    .filter((registro) => registro.estado === 'VIGENTE' && registro.cierreCompleto !== false && periodoEsElegible(registro.periodo, registro.periodoCerrado))
    .sort((a, b) => b.periodo.localeCompare(a.periodo))[0]
}

/** Valores iniciales como texto (el formulario edita cadenas). */
export function valoresIniciales(
  escenario: SimulationScenarioDetail,
  registroBase: RegistroFinanciero | undefined,
  llevaContabilidad = false,
): Record<string, string> {
  const sugeridos: Record<string, number> = { ...(SUGERENCIAS[escenario.codigo] ?? {}) }
  if (escenario.codigo === 'CONTRATACION_PERSONAL') sugeridos.reparteUtilidades = llevaContabilidad ? 1 : 0
  if (registroBase && Number.isFinite(registroBase.ingresosOperacionales) && registroBase.ingresosOperacionales >= 0) {
    sugeridos.ingresosMensualesBase = registroBase.ingresosOperacionales
    sugeridos.pctCostoVariable = registroBase.ingresosOperacionales === 0
      ? 0
      : Math.min(
          100,
          Math.max(0, Math.round((registroBase.costoVentas / registroBase.ingresosOperacionales) * 100)),
        )
  }
  const valores: Record<string, string> = {}
  for (const variable of escenario.variables) {
    const sugerido = sugeridos[variable.codigo]
    const minimo = variable.valor_minimo === null ? 0 : Number(variable.valor_minimo)
    valores[variable.codigo] = String(sugerido ?? minimo)
  }
  return valores
}
