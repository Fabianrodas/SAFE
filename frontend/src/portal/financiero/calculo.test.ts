import { describe, expect, it } from 'vitest'
import { balanceCuadrado, calcularIndicadores, calcularSaludDesdeIndicadores } from './calculo'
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
    expect(values.GES_04).toBe(36.5)
    expect(values.REN_04).toBe(0.3)
  })
})

describe('persisted financial health score', () => {
  it('derives the factor and total scores from persisted traffic lights', () => {
    const result = calcularSaludDesdeIndicadores([
      { factor: 'LIQUIDEZ', semaforo: 'VERDE' },
      { factor: 'SOLVENCIA', semaforo: 'AMARILLO' },
      { factor: 'GESTION', semaforo: 'ROJO' },
      { factor: 'RENTABILIDAD', semaforo: 'NO_DISPONIBLE' },
    ])

    expect(result.factores.map((factor) => factor.puntaje)).toEqual([100, 55, 15, 0])
    expect(result.puntaje).toBe(41.75)
    expect(result.etiqueta).toBe('En riesgo')
  })
})
