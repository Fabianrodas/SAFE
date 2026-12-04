import { describe, expect, it } from 'vitest'
import { EMPTY_DRAFT, validateStep1, validateStep3 } from './wizard'

describe('validación del contacto y representante', () => {
  it('explica que la cédula del representante debe tener diez dígitos', () => {
    const errors = validateStep3({
      ...EMPTY_DRAFT,
      contacto: { ...EMPTY_DRAFT.contacto, correo: 'info@ejemplo.ec', telefono: '022345678' },
      representante: { ...EMPTY_DRAFT.representante, nombre: 'Ana Pérez', cedula: '123456789' },
      ubicacion: { ...EMPTY_DRAFT.ubicacion, provincia: 'Pichincha', ciudad: 'Quito', direccion: 'Av. Central 123' },
    })

    expect(errors.representanteCedula).toBe('Ingresa los 10 dígitos de la cédula, sin espacios ni guiones.')
  })

  it('explica cómo corregir un correo incompleto antes de avanzar', () => {
    const errors = validateStep3({
      ...EMPTY_DRAFT,
      contacto: { ...EMPTY_DRAFT.contacto, correo: 'correo-incompleto', telefono: '022345678' },
      representante: { nombre: 'Ana Pérez', cedula: '1712345678' },
      ubicacion: { provincia: 'Pichincha', ciudad: 'Quito', direccion: 'Av. Central 123' },
    })

    expect(errors.correo).toBe('Ingresa un correo electrónico válido.')
  })
})

describe('validación de datos generales de empresa', () => {
  const draft = {
    ...EMPTY_DRAFT,
    nombre: 'Andes',
    ruc: '1792146739001',
    general: {
      ...EMPTY_DRAFT.general,
      razonSocial: 'Andes S.A.S.',
      fechaConstitucion: '2020-05-04',
      numeroEmpleados: '0',
    },
  }

  it('acepta una empresa natural sin empleados y no exige ventas anuales', () => {
    expect(validateStep1(draft, 'estructura-1', new Date('2026-12-05T01:00:00.000Z'))).toEqual({})
  })

  it.each(['-1', '1.5', '1e2'])('rechaza el número de empleados %s', (numeroEmpleados) => {
    const errors = validateStep1({
      ...draft,
      general: { ...draft.general, numeroEmpleados },
    }, 'estructura-1', new Date('2026-12-04T12:00:00.000Z'))

    expect(errors.numeroEmpleados).toBe('Ingresa un número entero de empleados igual o mayor a cero.')
  })

  it('compara la fecha de constitución con el día vigente en Ecuador', () => {
    const ahora = new Date('2026-12-05T01:00:00.000Z') // 20:00 del 4 de diciembre en Ecuador.
    expect(validateStep1({
      ...draft,
      general: { ...draft.general, fechaConstitucion: '2026-12-05' },
    }, 'estructura-1', ahora).fechaConstitucion).toBe('La fecha de constitución no puede ser futura en Ecuador.')
    expect(validateStep1({
      ...draft,
      general: { ...draft.general, fechaConstitucion: '2026-12-04' },
    }, 'estructura-1', ahora).fechaConstitucion).toBeUndefined()
  })
})
