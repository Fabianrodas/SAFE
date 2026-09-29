import { describe, expect, it } from 'vitest'
import { parseExpiracion } from './calculo'

describe('validación de expiración de tarjetas', () => {
  it('rechaza el mes previo al actual', () => {
    const previousMonth = new Date()
    previousMonth.setDate(0)
    const value = `${String(previousMonth.getMonth() + 1).padStart(2, '0')}/${String(previousMonth.getFullYear()).slice(-2)}`

    expect(parseExpiracion(value)).toMatchObject({ mes: null, anio: null })
    expect(parseExpiracion(value).error).toBe('La tarjeta está vencida.')
  })

  it('permite el mes y año actuales', () => {
    const current = new Date()
    const value = `${String(current.getMonth() + 1).padStart(2, '0')}/${String(current.getFullYear()).slice(-2)}`

    expect(parseExpiracion(value)).toEqual({ mes: current.getMonth() + 1, anio: current.getFullYear() })
  })
})
