import type { RegistroFinanciero } from '@/portal/types'
import type { FinancialConceptInput } from '@/api/public'

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export type CampoFinancieroKey = keyof Omit<
  RegistroFinanciero,
  'id' | 'periodo' | 'version' | 'revisionBorrador' | 'valores' | 'estado' | 'observaciones'
  | 'periodoCerrado' | 'sinActividad' | 'cierreCompleto' | 'calidadDatos' | 'createdAt' | 'updatedAt'
>

export type CampoDefinicion = {
  key: CampoFinancieroKey
  label: string
  codigo?: string
  tipoDato?: FinancialConceptInput['tipo_dato']
  unidad?: string | null
  obligatorio?: boolean
  hint?: string
  min?: number
  max?: number
  maxLength?: number
}

export const CODIGO_POR_CAMPO: Record<CampoFinancieroKey, string> = {
  efectivoEquivalentes: 'EFECTIVO',
  cuentasPorCobrar: 'CUENTAS_COBRAR',
  inventarios: 'INVENTARIOS',
  otrosActivosCorrientes: 'OTROS_ACTIVOS_CORRIENTES',
  activoFijoNeto: 'ACTIVO_FIJO_NETO',
  otrosActivosNoCorrientes: 'OTROS_ACTIVOS_NO_CORRIENTES',
  cuentasPorPagar: 'CUENTAS_PAGAR',
  deudaCortoPlazo: 'DEUDA_CORTO_PLAZO',
  otrosPasivosCorrientes: 'OTROS_PASIVOS_CORRIENTES',
  deudaLargoPlazo: 'DEUDA_LARGO_PLAZO',
  otrosPasivosNoCorrientes: 'OTROS_PASIVOS_NO_CORRIENTES',
  capitalSocial: 'CAPITAL_SOCIAL',
  resultadosAcumulados: 'RESULTADOS_ACUMULADOS',
  ingresosOperacionales: 'INGRESOS_OPERACIONALES',
  otrosIngresos: 'OTROS_INGRESOS',
  costoVentas: 'COSTO_VENTAS',
  gastosAdministracion: 'GASTOS_ADMINISTRACION',
  gastosVentas: 'GASTOS_VENTAS',
  otrosGastosOperacionales: 'OTROS_GASTOS_OPERACIONALES',
  gastosFinancieros: 'GASTOS_FINANCIEROS',
  impuestoRenta: 'IMPUESTO_RENTA',
  flujoOperacion: 'FLUJO_OPERACION',
  flujoInversion: 'FLUJO_INVERSION',
  flujoFinanciamiento: 'FLUJO_FINANCIAMIENTO',
  comprasPeriodo: 'COMPRAS_PERIODO',
  capex: 'CAPEX',
  depreciacion: 'DEPRECIACION',
  numeroEmpleadosPeriodo: 'NUMERO_EMPLEADOS_PERIODO',
  costoLaboral: 'COSTO_LABORAL',
  gastoID: 'GASTO_ID',
  unidadesVendidas: 'UNIDADES_VENDIDAS',
}

const PASO_POR_BLOQUE: Record<FinancialConceptInput['bloque'], 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9> = {
  ACTIVO: 2,
  PASIVO: 3,
  PATRIMONIO: 4,
  INGRESO: 5,
  COSTO: 6,
  GASTO: 7,
  FLUJO_EFECTIVO: 8,
  COMPLEMENTARIO: 9,
}

export function campoKeyDeConcepto(codigo: string): CampoFinancieroKey {
  const entry = Object.entries(CODIGO_POR_CAMPO).find(([, conceptCode]) => conceptCode === codigo)
  if (entry) return entry[0] as CampoFinancieroKey
  return codigo.toLowerCase().replace(/_([a-z0-9])/g, (_, character: string) => character.toUpperCase()) as CampoFinancieroKey
}

export function registroDesdeBorrador(remoto: {
  id: string
  periodo: string
  version: number
  estado?: RegistroFinanciero['estado']
  revision_borrador?: number
  observaciones: string | null
  valores: Record<string, string>
  periodo_cerrado?: boolean
  sin_actividad?: boolean
  cierre_completo?: boolean
  calidad_datos?: RegistroFinanciero['calidadDatos']
}): RegistroFinanciero {
  const registro = crearRegistroVacio()
  const values = { ...registro }
  for (const [campo, codigo] of Object.entries(CODIGO_POR_CAMPO)) {
    const value = remoto.valores[codigo]
    if (value !== undefined) values[campo as CampoFinancieroKey] = Number(value)
  }
  return {
    ...values,
    id: remoto.id,
    periodo: remoto.periodo,
    version: remoto.version,
    revisionBorrador: remoto.revision_borrador ?? 1,
    valores: { ...remoto.valores },
    estado: remoto.estado ?? 'BORRADOR',
    observaciones: remoto.observaciones ?? '',
    ...(remoto.periodo_cerrado !== undefined ? { periodoCerrado: remoto.periodo_cerrado } : {}),
    ...(remoto.sin_actividad !== undefined ? { sinActividad: remoto.sin_actividad } : {}),
    ...(remoto.cierre_completo !== undefined ? { cierreCompleto: remoto.cierre_completo } : {}),
    ...(remoto.calidad_datos !== undefined ? { calidadDatos: remoto.calidad_datos } : {}),
  }
}

export function valoresDesdeRegistro(
  registro: RegistroFinanciero,
  conceptos: FinancialConceptInput[],
): Record<string, string> {
  if (registro.valores) return { ...registro.valores }
  const values: Record<string, string> = {}
  for (const concept of conceptos) {
    const key = campoKeyDeConcepto(concept.codigo)
    const value = registro[key]
    if (typeof value === 'number' && Number.isFinite(value)) values[concept.codigo] = String(value)
  }
  return values
}

export function camposPorEsquema(conceptos: FinancialConceptInput[]): Record<2 | 3 | 4 | 5 | 6 | 7 | 8 | 9, CampoDefinicion[]> {
  const plantillaPorCodigo = new Map(
    Object.values(PASOS_CAMPOS)
      .flat()
      .map((campo) => [CODIGO_POR_CAMPO[campo.key], campo]),
  )
  const result: Record<2 | 3 | 4 | 5 | 6 | 7 | 8 | 9, CampoDefinicion[]> = {
    2: [], 3: [], 4: [], 5: [], 6: [], 7: [], 8: [], 9: [],
  }
  for (const concept of conceptos) {
    const template = plantillaPorCodigo.get(concept.codigo)
    const key = template?.key ?? campoKeyDeConcepto(concept.codigo)
    const min = concept.regla_validacion.min
    const max = concept.regla_validacion.max
    const maxLength = concept.regla_validacion.max_length
    result[PASO_POR_BLOQUE[concept.bloque]].push({
      key,
      codigo: concept.codigo,
      label: concept.nombre,
      tipoDato: concept.tipo_dato,
      unidad: concept.unidad,
      obligatorio: concept.obligatorio,
      ...(template?.hint ? { hint: template.hint } : {}),
      ...(typeof min === 'number' ? { min } : {}),
      ...(typeof max === 'number' ? { max } : {}),
      ...(typeof maxLength === 'number' ? { maxLength } : {}),
    })
  }
  return result
}

export const PASOS: { n: WizardStep; label: string }[] = [
  { n: 1, label: 'Periodo' },
  { n: 2, label: 'Activo' },
  { n: 3, label: 'Pasivo' },
  { n: 4, label: 'Patrimonio' },
  { n: 5, label: 'Ingresos' },
  { n: 6, label: 'Costos' },
  { n: 7, label: 'Gastos' },
  { n: 8, label: 'Flujo de efectivo' },
  { n: 9, label: 'Complementario' },
  { n: 10, label: 'Revisión' },
]

export const PASOS_CAMPOS: Record<2 | 3 | 4 | 5 | 6 | 7 | 8 | 9, CampoDefinicion[]> = {
  2: [
    { key: 'efectivoEquivalentes', label: 'Efectivo y equivalentes', min: 0 },
    { key: 'cuentasPorCobrar', label: 'Cuentas por cobrar', min: 0 },
    { key: 'inventarios', label: 'Inventarios', min: 0 },
    { key: 'otrosActivosCorrientes', label: 'Otros activos corrientes', min: 0 },
    { key: 'activoFijoNeto', label: 'Activo fijo neto', min: 0 },
    { key: 'otrosActivosNoCorrientes', label: 'Otros activos no corrientes', min: 0 },
  ],
  3: [
    { key: 'cuentasPorPagar', label: 'Cuentas por pagar', min: 0 },
    { key: 'deudaCortoPlazo', label: 'Deuda a corto plazo', min: 0 },
    { key: 'otrosPasivosCorrientes', label: 'Otros pasivos corrientes', min: 0 },
    { key: 'deudaLargoPlazo', label: 'Deuda a largo plazo', min: 0 },
    { key: 'otrosPasivosNoCorrientes', label: 'Otros pasivos no corrientes', min: 0 },
  ],
  4: [
    { key: 'capitalSocial', label: 'Capital social', min: 0 },
    { key: 'resultadosAcumulados', label: 'Resultados acumulados', hint: 'Puede ser negativo si hay pérdidas acumuladas' },
  ],
  5: [
    { key: 'ingresosOperacionales', label: 'Ingresos operacionales', min: 0 },
    { key: 'otrosIngresos', label: 'Otros ingresos', min: 0 },
  ],
  6: [{ key: 'costoVentas', label: 'Costo de ventas', min: 0 }],
  7: [
    { key: 'gastosAdministracion', label: 'Gastos de administración', min: 0 },
    { key: 'gastosVentas', label: 'Gastos de ventas', min: 0 },
    { key: 'otrosGastosOperacionales', label: 'Otros gastos operacionales', min: 0 },
    { key: 'gastosFinancieros', label: 'Gastos financieros', min: 0 },
    { key: 'impuestoRenta', label: 'Impuesto a la renta', min: 0 },
  ],
  8: [
    { key: 'flujoOperacion', label: 'Flujo de operación', hint: 'Puede ser negativo' },
    { key: 'flujoInversion', label: 'Flujo de inversión', hint: 'Puede ser negativo' },
    { key: 'flujoFinanciamiento', label: 'Flujo de financiamiento', hint: 'Puede ser negativo' },
  ],
  9: [
    { key: 'comprasPeriodo', label: 'Compras del periodo', min: 0 },
    { key: 'capex', label: 'Inversión en activos (CAPEX)', min: 0 },
    { key: 'depreciacion', label: 'Depreciación del periodo', min: 0 },
    { key: 'numeroEmpleadosPeriodo', label: 'Número de empleados', min: 0 },
    { key: 'costoLaboral', label: 'Costo laboral', min: 0 },
    { key: 'gastoID', label: 'Gasto en investigación y desarrollo', min: 0 },
    { key: 'unidadesVendidas', label: 'Unidades vendidas', min: 0 },
  ],
}

export function crearRegistroVacio(): RegistroFinanciero {
  return {
    id: crypto.randomUUID(),
    periodo: '',
    version: 1,
    revisionBorrador: 1,
    valores: {},
    estado: 'BORRADOR',
    observaciones: '',
    efectivoEquivalentes: 0,
    cuentasPorCobrar: 0,
    inventarios: 0,
    otrosActivosCorrientes: 0,
    activoFijoNeto: 0,
    otrosActivosNoCorrientes: 0,
    cuentasPorPagar: 0,
    deudaCortoPlazo: 0,
    otrosPasivosCorrientes: 0,
    deudaLargoPlazo: 0,
    otrosPasivosNoCorrientes: 0,
    capitalSocial: 0,
    resultadosAcumulados: 0,
    ingresosOperacionales: 0,
    otrosIngresos: 0,
    costoVentas: 0,
    gastosAdministracion: 0,
    gastosVentas: 0,
    otrosGastosOperacionales: 0,
    gastosFinancieros: 0,
    impuestoRenta: 0,
    flujoOperacion: 0,
    flujoInversion: 0,
    flujoFinanciamiento: 0,
    comprasPeriodo: 0,
    capex: 0,
    depreciacion: 0,
    numeroEmpleadosPeriodo: 0,
    costoLaboral: 0,
    gastoID: 0,
    unidadesVendidas: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}
