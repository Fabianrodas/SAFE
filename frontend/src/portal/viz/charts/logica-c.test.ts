import { describe, expect, it } from 'vitest'
import { diasHasta, nivelUso, textoDias, tramosCascada } from './logica-c'

describe('WaterfallChart', () => {
  it('apila restas desde el inicio y cierra en el total', () => {
    const tramos = tramosCascada([
      { id: 'i', etiqueta: 'Ingresos', valor: 52200, tipo: 'inicio' },
      { id: 'c', etiqueta: 'Costo', valor: 20000, tipo: 'resta' },
      { id: 'g', etiqueta: 'Gastos', valor: -8000, tipo: 'resta' },
      { id: 'u', etiqueta: 'Utilidad', valor: 0, tipo: 'total' },
    ])
    expect(tramos.map((t) => [t.desde, t.hasta])).toEqual([[0, 52200], [52200, 32200], [32200, 24200], [0, 24200]])
    expect(tramos[3].valor).toBe(24200)
  })
})

describe('ObligacionesTimeline', () => {
  it('cuenta días por fecha, sin zona horaria', () => {
    expect(diasHasta('2026-11-25', '2026-12-03')).toBe(8)
    expect(diasHasta('2026-11-25', '2026-11-24')).toBe(-1)
    expect(textoDias(0)).toBe('Vence hoy')
    expect(textoDias(-3)).toBe('Venció hace 3 días')
  })
})

describe('UsageMeter', () => {
  it('marca cerca del límite desde 80 % y excedido sobre 100 %', () => {
    expect(nivelUso(3, null)).toBe('ilimitado')
    expect(nivelUso(7, 10)).toBe('normal')
    expect(nivelUso(8, 10)).toBe('cerca')
    expect(nivelUso(11, 10)).toBe('excedido')
  })
})
