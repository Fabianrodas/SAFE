import { describe, expect, it } from 'vitest'
import { balanceCuadrado, calcularIndicadores, gastosTotales } from './calculo'
import { crearRegistroVacio } from './wizard-steps'

describe('financial balance tolerance', () => {
  it('accepts the inclusive limit when decimal inputs produce floating-point noise', () => {
    const record = crearRegistroVacio()
    record.efectivoEquivalentes = 2.14
    record.capitalSocial = 1.14

    expect(balanceCuadrado(record)).toBe(true)

    record.efectivoEquivalentes = 1.14
    record.capitalSocial = 2.14
    expect(balanceCuadrado(record)).toBe(true)
  })

  it('accepts discrepancies through USD 1.00 and rejects larger differences', () => {
    const record = crearRegistroVacio()
    record.efectivoEquivalentes = 100

    record.capitalSocial = 99
    expect(balanceCuadrado(record)).toBe(true)

    record.capitalSocial = 98.99
    expect(balanceCuadrado(record)).toBe(false)
  })

  it('keeps golden indicator values when formulas are evaluated by the safe parser', () => {
    const record = crearRegistroVacio()
    Object.assign(record, {
      efectivoEquivalentes: 300,
      cuentasPorCobrar: 200,
      inventarios: 100,
      otrosActivosCorrientes: 100,
      activoFijoNeto: 500,
      cuentasPorPagar: 150,
      deudaCortoPlazo: 50,
      deudaLargoPlazo: 100,
      capitalSocial: 500,
      resultadosAcumulados: 400,
      ingresosOperacionales: 2000,
      otrosIngresos: 100,
      costoVentas: 1000,
      gastosAdministracion: 200,
      gastosVentas: 100,
      otrosGastosOperacionales: 50,
      gastosFinancieros: 50,
      impuestoRenta: 100,
    })
    const values = Object.fromEntries(calcularIndicadores(record).map(({ codigo, valor }) => [codigo, valor]))

    expect(values.LIQ_01).toBe(3.5)
    expect(values.SOL_01).toBe(0.25)
    expect(values.GES_04).toBe(3)
    expect(values.REN_04).toBe(0.3)
  })

  it('uses a 30-day monthly basis for receivables collection', () => {
    const record = crearRegistroVacio()
    record.cuentasPorCobrar = 1000
    record.ingresosOperacionales = 10000

    const collectionDays = calcularIndicadores(record).find(({ codigo }) => codigo === 'GES_04')

    expect(collectionDays?.valor).toBe(3)
    expect(collectionDays?.valorFormateado).toContain('3')
  })

  it('does not score ratios with zero or negative equity denominators', () => {
    const record = crearRegistroVacio()
    Object.assign(record, {
      efectivoEquivalentes: 100,
      cuentasPorPagar: 150,
      capitalSocial: 10,
      resultadosAcumulados: -60,
      ingresosOperacionales: 1000,
    })

    const indicators = calcularIndicadores(record)
    const byCode = Object.fromEntries(indicators.map((indicator) => [indicator.codigo, indicator]))

    for (const code of ['SOL_02', 'SOL_07', 'REN_05', 'REN_08']) {
      expect(byCode[code]?.valor).toBeNull()
      expect(byCode[code]?.valorFormateado).toBe('No interpretable')
      expect(byCode[code]?.semaforo).toBe('NO_INTERPRETABLE')
    }
  })

  it('keeps cost of sales inside the single total costs and expenses measure', () => {
    const record = crearRegistroVacio()
    Object.assign(record, {
      costoVentas: 100,
      gastosAdministracion: 20,
      gastosVentas: 30,
      otrosGastosOperacionales: 10,
      gastosFinancieros: 5,
      impuestoRenta: 7,
    })

    expect(gastosTotales(record)).toBe(172)
  })
})
