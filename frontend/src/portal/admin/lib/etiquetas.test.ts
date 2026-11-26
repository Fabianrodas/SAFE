import { describe, expect, it } from 'vitest'
import { etiqueta } from './etiquetas'

describe('etiqueta', () => {
  it('pasa códigos a lenguaje natural', () => {
    expect(etiqueta('EN_REVISION')).toBe('En revisión')
    expect(etiqueta('ACTIVO')).toBe('Activo')
    expect(etiqueta('PRIORITARIO DEDICADO')).toBe('Prioritario dedicado')
    expect(etiqueta('SRI')).toBe('SRI')
    expect(etiqueta('IVA_MENSUAL')).toBe('IVA mensual')
    expect(etiqueta('Plan Crecimiento')).toBe('Plan Crecimiento')
    expect(etiqueta(null)).toBe('—')
  })
})
