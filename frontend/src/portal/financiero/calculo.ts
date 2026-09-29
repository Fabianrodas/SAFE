import type {
  FactorIndicador,
  IndicadorCalculado,
  RegistroFinanciero,
  SaludFinanciera,
  SemaforoIndicador,
} from '@/portal/types'
import { formatPorcentaje } from './formato'
import { evaluateFormula } from './formula'

export const BALANCE_TOLERANCE_USD = 1

function centsFromAmount(value: number): bigint | null {
  if (!Number.isFinite(value)) return null
  const [mantissa, rawExponent] = value.toString().toLowerCase().split('e')
  const exponent = rawExponent ? Number(rawExponent) : 0
  const sign = mantissa.startsWith('-') ? -1n : 1n
  const unsigned = mantissa.replace(/^[+-]/, '')
  const [integer = '0', fraction = ''] = unsigned.split('.')
  const digits = `${integer}${fraction}`.replace(/^0+(?=\d)/, '')
  const coefficient = BigInt(digits || '0')
  const centsPower = 2 + exponent - fraction.length
  if (centsPower >= 0) return sign * coefficient * 10n ** BigInt(centsPower)
  const divisor = 10n ** BigInt(-centsPower)
  if (coefficient % divisor !== 0n) return null
  return sign * (coefficient / divisor)
}

function sumCents(values: number[]): bigint | null {
  let total = 0n
  for (const value of values) {
    const cents = centsFromAmount(value)
    if (cents === null) return null
    total += cents
  }
  return total
}

export function activoCorriente(r: RegistroFinanciero): number {
  return r.efectivoEquivalentes + r.cuentasPorCobrar + r.inventarios + r.otrosActivosCorrientes
}

export function activoNoCorriente(r: RegistroFinanciero): number {
  return r.activoFijoNeto + r.otrosActivosNoCorrientes
}

export function activoTotal(r: RegistroFinanciero): number {
  return activoCorriente(r) + activoNoCorriente(r)
}

export function pasivoCorriente(r: RegistroFinanciero): number {
  return r.cuentasPorPagar + r.deudaCortoPlazo + r.otrosPasivosCorrientes
}

export function pasivoNoCorriente(r: RegistroFinanciero): number {
  return r.deudaLargoPlazo + r.otrosPasivosNoCorrientes
}

export function pasivoTotal(r: RegistroFinanciero): number {
  return pasivoCorriente(r) + pasivoNoCorriente(r)
}

export function patrimonio(r: RegistroFinanciero): number {
  return r.capitalSocial + r.resultadosAcumulados
}

export function utilidadBruta(r: RegistroFinanciero): number {
  return r.ingresosOperacionales - r.costoVentas
}

export function utilidadOperacional(r: RegistroFinanciero): number {
  return utilidadBruta(r) - r.gastosAdministracion - r.gastosVentas - r.otrosGastosOperacionales
}

export function uaii(r: RegistroFinanciero): number {
  return utilidadOperacional(r)
}

export function uai(r: RegistroFinanciero): number {
  return uaii(r) + r.otrosIngresos - r.gastosFinancieros
}

export function utilidadNeta(r: RegistroFinanciero): number {
  return uai(r) - r.impuestoRenta
}

export function gastosTotales(r: RegistroFinanciero): number {
  return (
    r.costoVentas +
    r.gastosAdministracion +
    r.gastosVentas +
    r.otrosGastosOperacionales +
    r.gastosFinancieros +
    r.impuestoRenta
  )
}

export function descuadreBalance(r: RegistroFinanciero): number {
  return activoTotal(r) - (pasivoTotal(r) + patrimonio(r))
}

export function balanceCuadrado(r: RegistroFinanciero): boolean {
  const assets = sumCents([
    r.efectivoEquivalentes,
    r.cuentasPorCobrar,
    r.inventarios,
    r.otrosActivosCorrientes,
    r.activoFijoNeto,
    r.otrosActivosNoCorrientes,
  ])
  const liabilitiesAndEquity = sumCents([
    r.cuentasPorPagar,
    r.deudaCortoPlazo,
    r.otrosPasivosCorrientes,
    r.deudaLargoPlazo,
    r.otrosPasivosNoCorrientes,
    r.capitalSocial,
    r.resultadosAcumulados,
  ])
  if (assets === null || liabilitiesAndEquity === null) return false
  const difference = assets - liabilitiesAndEquity
  const toleranceCents = BigInt(BALANCE_TOLERANCE_USD * 100)
  return (difference < 0n ? -difference : difference) <= toleranceCents
}

type DefinicionIndicador = {
  codigo: string
  factor: FactorIndicador
  nombre: string
  unidad: IndicadorCalculado['unidad']
  formula: string
  bueno: number
  regular: number
  mejorSiMayor: boolean
}

const CATALOGO_INDICADORES: DefinicionIndicador[] = [
  // Liquidez
  { codigo: 'LIQ_01', factor: 'LIQUIDEZ', nombre: 'Liquidez corriente', unidad: 'RATIO', formula: 'ACTIVO_CORRIENTE / PASIVO_CORRIENTE', bueno: 1.5, regular: 1.0, mejorSiMayor: true },
  { codigo: 'LIQ_02', factor: 'LIQUIDEZ', nombre: 'Prueba ácida', unidad: 'RATIO', formula: '(ACTIVO_CORRIENTE - INVENTARIOS) / PASIVO_CORRIENTE', bueno: 1.0, regular: 0.7, mejorSiMayor: true },
  // Solvencia (MVP: SOL_01 a SOL_07; SOL_08-12 quedan marcados FASE_2 en el dump y fuera de esta fase)
  { codigo: 'SOL_01', factor: 'SOLVENCIA', nombre: 'Endeudamiento del activo', unidad: 'PORCENTAJE', formula: 'PASIVO_TOTAL / ACTIVO_TOTAL', bueno: 0.4, regular: 0.6, mejorSiMayor: false },
  { codigo: 'SOL_02', factor: 'SOLVENCIA', nombre: 'Endeudamiento patrimonial', unidad: 'RATIO', formula: 'PASIVO_TOTAL / PATRIMONIO', bueno: 1.0, regular: 2.0, mejorSiMayor: false },
  { codigo: 'SOL_03', factor: 'SOLVENCIA', nombre: 'Endeudamiento del activo fijo', unidad: 'RATIO', formula: 'PATRIMONIO / ACTIVO_FIJO_NETO', bueno: 1.0, regular: 0.75, mejorSiMayor: true },
  { codigo: 'SOL_04', factor: 'SOLVENCIA', nombre: 'Endeudamiento a corto plazo', unidad: 'PORCENTAJE', formula: 'PASIVO_CORRIENTE / PASIVO_TOTAL', bueno: 0.5, regular: 0.7, mejorSiMayor: false },
  { codigo: 'SOL_05', factor: 'SOLVENCIA', nombre: 'Endeudamiento a largo plazo', unidad: 'PORCENTAJE', formula: 'PASIVO_NO_CORRIENTE / PASIVO_TOTAL', bueno: 0.5, regular: 0.3, mejorSiMayor: true },
  { codigo: 'SOL_06', factor: 'SOLVENCIA', nombre: 'Cobertura de intereses', unidad: 'RATIO', formula: 'UTILIDAD_OPERACIONAL / GASTOS_FINANCIEROS', bueno: 3, regular: 1.5, mejorSiMayor: true },
  { codigo: 'SOL_07', factor: 'SOLVENCIA', nombre: 'Apalancamiento', unidad: 'RATIO', formula: 'ACTIVO_TOTAL / PATRIMONIO', bueno: 1.5, regular: 2.5, mejorSiMayor: false },
  // Gestión (MVP: GES_01-04, 06, 07; GES_05 queda marcado FASE_2 en el dump)
  { codigo: 'GES_01', factor: 'GESTION', nombre: 'Rotación de cartera', unidad: 'VECES', formula: 'INGRESOS_OPERACIONALES / CUENTAS_COBRAR', bueno: 8, regular: 4, mejorSiMayor: true },
  { codigo: 'GES_02', factor: 'GESTION', nombre: 'Rotación de activo fijo', unidad: 'VECES', formula: 'INGRESOS_OPERACIONALES / ACTIVO_FIJO_NETO', bueno: 2, regular: 1, mejorSiMayor: true },
  { codigo: 'GES_03', factor: 'GESTION', nombre: 'Rotación de ventas', unidad: 'VECES', formula: 'INGRESOS_OPERACIONALES / ACTIVO_TOTAL', bueno: 1, regular: 0.5, mejorSiMayor: true },
  { codigo: 'GES_04', factor: 'GESTION', nombre: 'Periodo medio de cobranza', unidad: 'DIAS', formula: 'CUENTAS_COBRAR * 365 / INGRESOS_OPERACIONALES', bueno: 30, regular: 60, mejorSiMayor: false },
  { codigo: 'GES_06', factor: 'GESTION', nombre: 'Impacto de gastos de administración y ventas', unidad: 'PORCENTAJE', formula: '(GASTOS_ADMINISTRACION + GASTOS_VENTAS) / INGRESOS_OPERACIONALES', bueno: 0.2, regular: 0.35, mejorSiMayor: false },
  { codigo: 'GES_07', factor: 'GESTION', nombre: 'Impacto de la carga financiera', unidad: 'PORCENTAJE', formula: 'GASTOS_FINANCIEROS / INGRESOS_OPERACIONALES', bueno: 0.05, regular: 0.1, mejorSiMayor: false },
  // Rentabilidad (MVP: REN_01-05, 07-09; REN_06 queda marcado FASE_2 en el dump)
  { codigo: 'REN_01', factor: 'RENTABILIDAD', nombre: 'Rentabilidad neta del activo', unidad: 'PORCENTAJE', formula: 'UTILIDAD_NETA / ACTIVO_TOTAL', bueno: 0.08, regular: 0.03, mejorSiMayor: true },
  { codigo: 'REN_02', factor: 'RENTABILIDAD', nombre: 'Margen bruto', unidad: 'PORCENTAJE', formula: 'UTILIDAD_BRUTA / INGRESOS_OPERACIONALES', bueno: 0.35, regular: 0.2, mejorSiMayor: true },
  { codigo: 'REN_03', factor: 'RENTABILIDAD', nombre: 'Margen operacional', unidad: 'PORCENTAJE', formula: 'UTILIDAD_OPERACIONAL / INGRESOS_OPERACIONALES', bueno: 0.15, regular: 0.05, mejorSiMayor: true },
  { codigo: 'REN_04', factor: 'RENTABILIDAD', nombre: 'Rentabilidad neta de ventas', unidad: 'PORCENTAJE', formula: 'UTILIDAD_NETA / INGRESOS_OPERACIONALES', bueno: 0.1, regular: 0.04, mejorSiMayor: true },
  { codigo: 'REN_05', factor: 'RENTABILIDAD', nombre: 'Rentabilidad operacional del patrimonio', unidad: 'PORCENTAJE', formula: 'UTILIDAD_OPERACIONAL / PATRIMONIO', bueno: 0.15, regular: 0.05, mejorSiMayor: true },
  { codigo: 'REN_07', factor: 'RENTABILIDAD', nombre: 'Rentabilidad operacional del activo', unidad: 'PORCENTAJE', formula: 'UTILIDAD_OPERACIONAL / ACTIVO_TOTAL', bueno: 0.1, regular: 0.04, mejorSiMayor: true },
  { codigo: 'REN_08', factor: 'RENTABILIDAD', nombre: 'ROE', unidad: 'PORCENTAJE', formula: 'UTILIDAD_NETA / PATRIMONIO', bueno: 0.15, regular: 0.06, mejorSiMayor: true },
  { codigo: 'REN_09', factor: 'RENTABILIDAD', nombre: 'ROA', unidad: 'PORCENTAJE', formula: 'UTILIDAD_NETA / ACTIVO_TOTAL', bueno: 0.08, regular: 0.03, mejorSiMayor: true },
]

function variablesFormula(r: RegistroFinanciero): Record<string, number> {
  const variables: Record<string, number> = {
    EFECTIVO: r.efectivoEquivalentes,
    CUENTAS_COBRAR: r.cuentasPorCobrar,
    INVENTARIOS: r.inventarios,
    OTROS_ACTIVOS_CORRIENTES: r.otrosActivosCorrientes,
    ACTIVO_FIJO_NETO: r.activoFijoNeto,
    OTROS_ACTIVOS_NO_CORRIENTES: r.otrosActivosNoCorrientes,
    CUENTAS_PAGAR: r.cuentasPorPagar,
    DEUDA_CORTO_PLAZO: r.deudaCortoPlazo,
    OTROS_PASIVOS_CORRIENTES: r.otrosPasivosCorrientes,
    DEUDA_LARGO_PLAZO: r.deudaLargoPlazo,
    OTROS_PASIVOS_NO_CORRIENTES: r.otrosPasivosNoCorrientes,
    CAPITAL_SOCIAL: r.capitalSocial,
    RESULTADOS_ACUMULADOS: r.resultadosAcumulados,
    INGRESOS_OPERACIONALES: r.ingresosOperacionales,
    OTROS_INGRESOS: r.otrosIngresos,
    COSTO_VENTAS: r.costoVentas,
    GASTOS_ADMINISTRACION: r.gastosAdministracion,
    GASTOS_VENTAS: r.gastosVentas,
    OTROS_GASTOS_OPERACIONALES: r.otrosGastosOperacionales,
    GASTOS_FINANCIEROS: r.gastosFinancieros,
    IMPUESTO_RENTA: r.impuestoRenta,
    FLUJO_OPERACION: r.flujoOperacion,
    FLUJO_INVERSION: r.flujoInversion,
    FLUJO_FINANCIAMIENTO: r.flujoFinanciamiento,
    COMPRAS_PERIODO: r.comprasPeriodo,
    CAPEX: r.capex,
    DEPRECIACION: r.depreciacion,
    NUMERO_EMPLEADOS_PERIODO: r.numeroEmpleadosPeriodo,
    COSTO_LABORAL: r.costoLaboral,
    GASTO_ID: r.gastoID,
    UNIDADES_VENDIDAS: r.unidadesVendidas,
  }
  const derivedFormulas: Record<string, string> = {
    ACTIVO_CORRIENTE: 'EFECTIVO + CUENTAS_COBRAR + INVENTARIOS + OTROS_ACTIVOS_CORRIENTES',
    ACTIVO_NO_CORRIENTE: 'ACTIVO_FIJO_NETO + OTROS_ACTIVOS_NO_CORRIENTES',
    ACTIVO_TOTAL: 'ACTIVO_CORRIENTE + ACTIVO_NO_CORRIENTE',
    PASIVO_CORRIENTE: 'CUENTAS_PAGAR + DEUDA_CORTO_PLAZO + OTROS_PASIVOS_CORRIENTES',
    PASIVO_NO_CORRIENTE: 'DEUDA_LARGO_PLAZO + OTROS_PASIVOS_NO_CORRIENTES',
    PASIVO_TOTAL: 'PASIVO_CORRIENTE + PASIVO_NO_CORRIENTE',
    PATRIMONIO: 'CAPITAL_SOCIAL + RESULTADOS_ACUMULADOS',
    UTILIDAD_BRUTA: 'INGRESOS_OPERACIONALES - COSTO_VENTAS',
    UTILIDAD_OPERACIONAL: 'UTILIDAD_BRUTA - GASTOS_ADMINISTRACION - GASTOS_VENTAS - OTROS_GASTOS_OPERACIONALES',
    UAII: 'UTILIDAD_OPERACIONAL',
    UAI: 'UAII + OTROS_INGRESOS - GASTOS_FINANCIEROS',
    UTILIDAD_NETA: 'UAI - IMPUESTO_RENTA',
  }
  for (const [name, expression] of Object.entries(derivedFormulas)) {
    variables[name] = evaluateFormula(expression, variables)
  }
  return variables
}

function calcularSemaforo(valor: number, def: DefinicionIndicador): SemaforoIndicador {
  if (def.mejorSiMayor) {
    if (valor >= def.bueno) return 'VERDE'
    if (valor >= def.regular) return 'AMARILLO'
    return 'ROJO'
  }
  if (valor <= def.bueno) return 'VERDE'
  if (valor <= def.regular) return 'AMARILLO'
  return 'ROJO'
}

function formatearValor(unidad: IndicadorCalculado['unidad'], valor: number): string {
  switch (unidad) {
    case 'PORCENTAJE':
      return formatPorcentaje(valor)
    case 'DIAS':
      return `${Math.round(valor)} días`
    case 'VECES':
      return `${valor.toFixed(2)}x`
    case 'RATIO':
      return valor.toFixed(2)
  }
}

export function calcularIndicadores(r: RegistroFinanciero): IndicadorCalculado[] {
  const variables = variablesFormula(r)
  return CATALOGO_INDICADORES.map((def) => {
    const valor = evaluateFormula(def.formula, variables)
    return {
      codigo: def.codigo,
      factor: def.factor,
      nombre: def.nombre,
      unidad: def.unidad,
      valor,
      valorFormateado: formatearValor(def.unidad, valor),
      semaforo: calcularSemaforo(valor, def),
      mejorSiMayor: def.mejorSiMayor,
    }
  })
}

export function calcularDiagnostico(r: RegistroFinanciero): string[] {
  const indicadores = calcularIndicadores(r)
  const rojos = indicadores.filter((i) => i.semaforo === 'ROJO')
  const verdes = indicadores.filter((i) => i.semaforo === 'VERDE')
  const lineas: string[] = []

  if (rojos.length === 0) {
    lineas.push('Estado general: Saludable — ningún indicador está en zona de riesgo.')
  } else if (rojos.length <= 2) {
    lineas.push(`Estado general: Atención — ${rojos.length} indicador(es) fuera de rango saludable.`)
  } else {
    lineas.push(`Estado general: En riesgo — ${rojos.length} indicadores fuera de rango saludable.`)
  }

  if (verdes.length > 0) {
    lineas.push(`Principal fortaleza: ${verdes[0].nombre} en ${verdes[0].valorFormateado}.`)
  }
  if (rojos.length > 0) {
    lineas.push(`Principal riesgo: ${rojos[0].nombre} en ${rojos[0].valorFormateado}.`)
  }
  if (!balanceCuadrado(r)) {
    lineas.push('El balance de este registro no cuadra — revisa los valores cargados.')
  }
  return lineas
}

const PESO_FACTOR: Record<FactorIndicador, number> = {
  LIQUIDEZ: 0.25,
  SOLVENCIA: 0.25,
  GESTION: 0.2,
  RENTABILIDAD: 0.3,
}

function puntajeSemaforo(semaforo: SemaforoIndicador): number {
  switch (semaforo) {
    case 'VERDE':
      return 100
    case 'AMARILLO':
      return 55
    case 'ROJO':
      return 15
    case 'NO_DISPONIBLE':
      return 0
  }
}

export function calcularSaludFinanciera(r: RegistroFinanciero): SaludFinanciera {
  return calcularSaludDesdeIndicadores(calcularIndicadores(r))
}

export function calcularSaludDesdeIndicadores(
  indicadores: Pick<IndicadorCalculado, 'factor' | 'semaforo'>[],
): SaludFinanciera {
  const factores = (Object.keys(PESO_FACTOR) as FactorIndicador[]).map((factor) => {
    const delFactor = indicadores.filter((i) => i.factor === factor)
    const puntaje = delFactor.length === 0
      ? 0
      : delFactor.reduce((suma, i) => suma + puntajeSemaforo(i.semaforo), 0) / delFactor.length
    return { factor, puntaje, peso: PESO_FACTOR[factor] }
  })
  const puntaje = factores.reduce((suma, f) => suma + f.puntaje * f.peso, 0)
  const etiqueta: SaludFinanciera['etiqueta'] =
    puntaje >= 80 ? 'Saludable' : puntaje >= 60 ? 'Estable' : puntaje >= 40 ? 'En riesgo' : 'Crítico'
  return { puntaje, etiqueta, factores }
}

export type DescripcionIndicador = Pick<IndicadorCalculado, 'codigo' | 'factor' | 'nombre' | 'unidad' | 'mejorSiMayor'>

export function listarIndicadores(): DescripcionIndicador[] {
  return CATALOGO_INDICADORES.map((def) => ({
    codigo: def.codigo,
    factor: def.factor,
    nombre: def.nombre,
    unidad: def.unidad,
    mejorSiMayor: def.mejorSiMayor,
  }))
}
