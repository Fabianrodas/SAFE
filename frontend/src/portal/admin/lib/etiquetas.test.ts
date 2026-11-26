import { describe, expect, it } from 'vitest'
import { conModulosLegibles, etiqueta, modulo } from './etiquetas'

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

describe('modulo', () => {
  it('traduce los módulos técnicos', () => {
    expect(modulo('collaborators')).toBe('Colaboradores')
    expect(modulo('DEMO')).toBe('Demostración')
    expect(conModulosLegibles('Error HTTP 500 en collaborators')).toBe('Error HTTP 500 en Colaboradores')
  })
})
