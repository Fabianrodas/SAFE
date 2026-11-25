import { describe, expect, it } from 'vitest'
import { formatDelta, formatEje, formatMesCorto, formatMesLargo, formatValor } from './format'

// Intl usa espacios no separables entre número y unidad en algunos motores.
const plano = (texto: string) => texto.replace(/[\u00a0\u202f]/g, ' ')

describe('formatValor', () => {
  it('formatea cada unidad en es-EC', () => {
    expect(plano(formatValor(52200, 'MONEDA'))).toBe('$52.200')
    expect(plano(formatValor(0.397291, 'PORCENTAJE'))).toBe('39,7 %')
    expect(plano(formatValor(3.10989, 'VECES'))).toBe('3,11 veces')
    expect(plano(formatValor(62.231801, 'DIAS'))).toBe('62 días')
    expect(plano(formatValor(1, 'DIAS'))).toBe('1 día')
    expect(plano(formatValor(1.666, 'NUMERO'))).toBe('1,67')
  })

  it('muestra centavos solo cuando se piden y existen', () => {
    expect(plano(formatValor(390.5, 'MONEDA', { centavos: true }))).toBe('$390,50')
    expect(plano(formatValor(390, 'MONEDA', { centavos: true }))).toBe('$390')
  })

  it('usa el signo menos tipográfico en negativos', () => {
    expect(plano(formatValor(-1200, 'MONEDA'))).toBe('−$1.200')
  })

  it('devuelve una raya cuando no hay dato', () => {
    expect(formatValor(null, 'MONEDA')).toBe('—')
    expect(formatValor(Number.NaN, 'VECES')).toBe('—')
    expect(formatValor(undefined, 'DIAS')).toBe('—')
  })
})

describe('formatEje', () => {
  it('abrevia montos grandes', () => {
    expect(plano(formatEje(52200, 'MONEDA'))).toBe('$52 mil')
    expect(plano(formatEje(1_500_000, 'MONEDA'))).toBe('$1,5 M')
    expect(plano(formatEje(2_000_000, 'MONEDA'))).toBe('$2 M')
    expect(plano(formatEje(800, 'MONEDA'))).toBe('$800')
  })

  it('formatea porcentajes y veces de forma compacta', () => {
    expect(plano(formatEje(0.4, 'PORCENTAJE'))).toBe('40 %')
    expect(plano(formatEje(3.11, 'VECES'))).toBe('3,1x')
  })
})

describe('formatDelta', () => {
  it('lleva signo y la unidad del cambio', () => {
    expect(plano(formatDelta({ valor: 0.017 }, 'PORCENTAJE'))).toBe('+1,7 pp')
    expect(plano(formatDelta({ valor: -0.03 }, 'VECES'))).toBe('−0,03 veces')
    expect(plano(formatDelta({ valor: 600 }, 'MONEDA'))).toBe('+$600')
    expect(plano(formatDelta({ valor: 4 }, 'DIAS'))).toBe('+4 días')
    expect(plano(formatDelta({ valor: 0 }, 'NUMERO'))).toBe('0')
  })

  it('no muestra signo cuando el cambio se redondea a cero', () => {
    expect(plano(formatDelta({ valor: -0.4 }, 'DIAS'))).toBe('0 días')
    expect(plano(formatDelta({ valor: -0.3 }, 'MONEDA'))).toBe('$0')
    expect(plano(formatDelta({ valor: -0.00004 }, 'PORCENTAJE'))).toBe('0,0 pp')
    expect(plano(formatDelta({ valor: -0.001 }, 'VECES'))).toBe('0,00 veces')
    expect(plano(formatDelta({ valor: -0.6 }, 'DIAS'))).toBe('−1 día')
  })
})

describe('meses', () => {
  it('no depende de la zona horaria local', () => {
    expect(formatMesCorto('2026-10-01')).toBe('oct')
    expect(formatMesLargo('2026-10-01')).toBe('octubre de 2026')
  })
})
