import { describe, expect, it } from 'vitest'
import { lecturas, puntosDesempeno } from './desempeno'

describe('desempeño financiero', () => {
  const puntos = puntosDesempeno({
    periodos: ['2026-05-01', '2026-06-01', '2026-07-01'],
    ingresos: [46200, 47400, 52200],
    gastos: [34700, 35200, 37200],
    utilidad: [12000, 12700, 15500],
    ingresosAnioAnterior: [null, 0, 45000],
  })

  it('calcula margen y variación contra el mismo mes del año anterior', () => {
    expect(puntos[0]!.margen).toBeCloseTo(12000 / 46200)
    expect(puntos[0]!.variacionIngresos).toBeNull()
    expect(puntos[2]!.variacionIngresos).toBeCloseTo(0.16)
    expect(puntos[1]!.variacionIngresos).toBeNull()
  })

  it('resume crecimiento, mejor mes y ritmo de gastos', () => {
    const l = lecturas(puntos)
    expect(l.crecimientoIngresos).toBeCloseTo((52200 - 46200) / 46200)
    expect(l.mejorMes?.periodo).toBe('2026-07-01')
    expect(l.gastosMasRapido).toBe(false)
  })

  it('no inventa lecturas con un solo periodo', () => {
    const l = lecturas(puntosDesempeno({ periodos: ['2026-05-01'], ingresos: [100], gastos: [80], utilidad: [20] }))
    expect(l.crecimientoIngresos).toBeNull()
    expect(l.mejorMes).toBeNull()
  })
})
