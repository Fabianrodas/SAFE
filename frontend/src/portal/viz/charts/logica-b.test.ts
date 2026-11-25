import { describe, expect, it } from 'vitest'
import { cambioFavorable, dominioBullet, escalaCambio, ordenarFilas, variacionRelativa, zonasBullet } from './logica-b'

describe('BulletIndicator', () => {
  it('ordena las zonas según mejor_si_mayor', () => {
    const dominio = dominioBullet([3.11, 1.5, 1])
    expect(dominio[0]).toBe(0)
    expect(dominio[1]).toBeGreaterThan(3.11)
    expect(zonasBullet({ bueno: 1.5, regular: 1, mejorSiMayor: true }, dominio).map((z) => z.semaforo)).toEqual(['ROJO', 'AMARILLO', 'VERDE'])
    expect(zonasBullet({ bueno: 30, regular: 60, mejorSiMayor: false }, [0, 90]).map((z) => [z.semaforo, z.desde, z.hasta])).toEqual([
      ['VERDE', 0, 30],
      ['AMARILLO', 30, 60],
      ['ROJO', 60, 90],
    ])
  })

  it('no rompe sin datos', () => {
    expect(dominioBullet([null, undefined])).toEqual([0, 1])
  })
})

describe('DumbbellChart', () => {
  it('colorea por mejora, no por dirección', () => {
    expect(cambioFavorable({ a: 0.6, b: 0.4, mejorSiMayor: false })).toBe(true)
    expect(cambioFavorable({ a: 1.2, b: 1.0, mejorSiMayor: true })).toBe(false)
    expect(cambioFavorable({ a: 1, b: 1, mejorSiMayor: true })).toBeNull()
    expect(cambioFavorable({ a: 1, b: 2, mejorSiMayor: null })).toBeNull()
  })

  it('usa una escala común de variación relativa', () => {
    expect(variacionRelativa({ a: 46200, b: 52200 })).toBeCloseTo(0.1299, 3)
    expect(variacionRelativa({ a: 0, b: 2 })).toBeNull()
    expect(escalaCambio([0.13, -0.02, null])).toBe(0.15)
    expect(escalaCambio([0.001])).toBe(0.05)
  })
})

describe('DataTable', () => {
  it('ordena y deja los nulos al final en ambas direcciones', () => {
    const columna = { id: 'v', titulo: 'V', render: () => null, valorOrden: (f: { v: number | null }) => f.v }
    const filas = [{ v: 2 }, { v: null }, { v: 5 }]
    expect(ordenarFilas(filas, columna, 'asc').map((f) => f.v)).toEqual([2, 5, null])
    expect(ordenarFilas(filas, columna, 'desc').map((f) => f.v)).toEqual([5, 2, null])
  })
})
