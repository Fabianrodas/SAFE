import { describe, expect, it } from 'vitest'
import { evaluateFormula, FormulaError, parseFormula } from './formula'

describe('safe financial formula evaluator', () => {
  it('evaluates arithmetic precedence, unary signs and parentheses', () => {
    expect(evaluateFormula('1 + 2 * -(3 - 5)', {})).toBe(5)
  })

  it('builds an allowlisted AST with arithmetic precedence', () => {
    expect(parseFormula('ACTIVO_TOTAL + 2 * 3')).toEqual({
      type: 'binary',
      operator: '+',
      left: { type: 'variable', name: 'ACTIVO_TOTAL' },
      right: {
        type: 'binary',
        operator: '*',
        left: { type: 'number', value: 2 },
        right: { type: 'number', value: 3 },
      },
    })
  })

  it('evaluates golden derived-magnitude and indicator formulas', () => {
    const variables = {
      EFECTIVO: 50,
      CUENTAS_COBRAR: 20,
      INVENTARIOS: 30,
      ACTIVO_CORRIENTE: 100,
      PASIVO_CORRIENTE: 50,
    }
    expect(evaluateFormula('EFECTIVO + CUENTAS_COBRAR + INVENTARIOS', variables)).toBe(100)
    expect(evaluateFormula('(ACTIVO_CORRIENTE - INVENTARIOS) / PASIVO_CORRIENTE', variables)).toBe(1.4)
  })

  it('marks division by zero as not interpretable instead of a measured zero', () => {
    expect(() => evaluateFormula('10 / 0', {})).toThrow(
      expect.objectContaining({ code: 'DIVISION_BY_ZERO' }),
    )
    expect(() => evaluateFormula('0 / 0', {})).toThrow(
      expect.objectContaining({ code: 'DIVISION_BY_ZERO' }),
    )
  })

  it('rejects unknown identifiers with a stable formula error', () => {
    expect(() => evaluateFormula('ACTIVO_TOTAL + SECRETO', { ACTIVO_TOTAL: 100 })).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_VARIABLE' }),
    )
  })

  it.each([
    'globalThis.alert(1)',
    '1; globalThis.alert(1)',
    'Math.max(1, 2)',
    '1 ** 2',
    'ACTIVO_TOTAL.constructor',
  ])('rejects executable or unsupported syntax: %s', (expression) => {
    expect(() => evaluateFormula(expression, { ACTIVO_TOTAL: 100 })).toThrow(FormulaError)
  })

  it('rejects formulas beyond the parser resource limits', () => {
    expect(() => evaluateFormula('1+'.repeat(300) + '1', {})).toThrow(
      expect.objectContaining({ code: 'FORMULA_TOO_LONG' }),
    )
    expect(() => evaluateFormula('('.repeat(33) + '1' + ')'.repeat(33), {})).toThrow(
      expect.objectContaining({ code: 'FORMULA_TOO_COMPLEX' }),
    )
  })
})
