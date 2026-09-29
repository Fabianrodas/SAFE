import { describe, expect, it } from 'vitest'
import { balanceCuadrado } from './calculo'
import { crearRegistroVacio } from './wizard-steps'

describe('financial balance tolerance', () => {
  it('accepts discrepancies through USD 1.00 and rejects larger differences', () => {
    const record = crearRegistroVacio()
    record.efectivoEquivalentes = 100

    record.capitalSocial = 99
    expect(balanceCuadrado(record)).toBe(true)

    record.capitalSocial = 98.99
    expect(balanceCuadrado(record)).toBe(false)
  })
})
