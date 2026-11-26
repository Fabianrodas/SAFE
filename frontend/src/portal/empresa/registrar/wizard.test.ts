import { describe, expect, it } from 'vitest'
import { EMPTY_DRAFT, validateStep3 } from './wizard'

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
})
