import { describe, expect, it } from 'vitest'
import type { EspecialidadColaboradorRelacion } from '@/portal/types'
import { validarEspecialidades } from './calculo'

const relation = (overrides: Partial<EspecialidadColaboradorRelacion> = {}): EspecialidadColaboradorRelacion => ({
  especialidadId: 'specialty-one', esPrincipal: true, aniosExperiencia: null, activo: true,
  ...overrides,
})

describe('validarEspecialidades', () => {
  it.each([null, 0, 1, 120])('accepts unknown or integral experience: %s', (years) => {
    expect(validarEspecialidades([relation({ aniosExperiencia: years })])).toBeNull()
  })
  it.each([-1, 121, 0.5, NaN, Infinity, -Infinity])('rejects invalid experience: %s', (years) => {
    expect(validarEspecialidades([relation({ aniosExperiencia: years })])).toMatch(/entero/)
  })
  it('requires an active set and exactly one primary', () => {
    expect(validarEspecialidades([])).toMatch(/al menos una/)
    expect(validarEspecialidades([relation({ activo: false })])).toMatch(/al menos una/)
    expect(validarEspecialidades([relation({ esPrincipal: false })])).toMatch(/exactamente una/)
    expect(validarEspecialidades([relation(), relation({ especialidadId: 'second' })])).toMatch(/exactamente una/)
  })
  it('rejects duplicates and retired catalogue entries', () => {
    expect(validarEspecialidades([relation(), relation({ esPrincipal: false })])).toMatch(/repetir/)
    expect(validarEspecialidades([relation({ catalogoActivo: false })])).toMatch(/retiradas/)
  })
  it('allows fifty distinct entries and rejects the fifty-first', () => {
    const set = Array.from({ length: 50 }, (_, index) => relation({
      especialidadId: `specialty-${index}`, esPrincipal: index === 0,
    }))
    expect(validarEspecialidades(set)).toBeNull()
    expect(validarEspecialidades([...set, relation({ especialidadId: 'extra', esPrincipal: false })])).toMatch(/50/)
  })
})
