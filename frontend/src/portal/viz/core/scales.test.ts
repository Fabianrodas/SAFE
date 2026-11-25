import { describe, expect, it } from 'vitest'
import { crearEscalas, dominioY } from './scales'

describe('dominioY', () => {
  it('en líneas se ajusta al rango y no arranca en cero (H16)', () => {
    const [min, max] = dominioY([46200, 47400, 48600, 49800, 51000, 52200], 'linea')
    expect(min).toBeGreaterThan(40000)
    expect(min).toBeLessThan(46200)
    expect(max).toBeGreaterThan(52200)
  })

  it('en barras siempre incluye el cero', () => {
    expect(dominioY([46200, 52200], 'barras')).toEqual([0, 52200])
    expect(dominioY([-300, 500], 'barras')).toEqual([-300, 500])
  })

  it('no inventa negativos por el margen cuando los datos son positivos', () => {
    const [min] = dominioY([0.5, 10], 'linea')
    expect(min).toBe(0)
  })

  it('da altura a una serie plana y tolera datos vacíos o inválidos', () => {
    expect(dominioY([3, 3], 'linea')).toEqual([2.7, 3.3])
    expect(dominioY([null, Number.NaN], 'area')).toEqual([0, 1])
  })
})

describe('crearEscalas', () => {
  const base = { ancho: 400, alto: 200, categorias: ['a', 'b', 'c'], valores: [10, 20, 30] }

  it('ubica los extremos de una línea en los bordes del área interna', () => {
    const e = crearEscalas({ ...base, forma: 'linea' })
    expect(e.x('a')).toBe(0)
    expect(e.x('c')).toBe(e.anchoInterno)
    expect(e.anchoBanda).toBe(0)
  })

  it('en barras centra cada categoría dentro de su banda', () => {
    const e = crearEscalas({ ...base, forma: 'barras' })
    expect(e.anchoBanda).toBeGreaterThan(0)
    expect(e.x('a')).toBeGreaterThan(e.anchoBanda / 2 - 1)
    expect(e.y(0)).toBe(e.altoInterno)
  })

  it('produce ticks dentro del dominio redondeado', () => {
    const e = crearEscalas({ ...base, forma: 'barras' })
    expect(e.ticksY[0]).toBe(0)
    expect(e.ticksY[e.ticksY.length - 1]).toBeGreaterThanOrEqual(30)
  })
})
