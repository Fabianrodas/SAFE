import { describe, expect, it } from 'vitest'
import { mensajeGeneracion } from './mensajes-generacion'

describe('mensajeGeneracion', () => {
  it('hides obligations that do not apply to the saved tax profile', () => {
    const result = mensajeGeneracion({
      created_count: 0,
      recalculated_count: 0,
      existing_count: 0,
      skipped: [
        { codigo: 'IVA_MENSUAL', reason: 'PROFILE_PERIODICITY_NOT_APPLICABLE' },
      ],
    })

    expect(result.resumen).toContain('Tu calendario ya está al día')
    expect(result.detalles).toEqual([])
  })

  it('explains missing tax-calendar data without exposing internal codes', () => {
    const result = mensajeGeneracion({
      created_count: 0,
      recalculated_count: 0,
      existing_count: 0,
      skipped: [
        { codigo: 'IVA_MENSUAL', reason: 'MISSING_LOCAL_HOLIDAY_COVERAGE' },
      ],
    })

    expect(result.detalles.join(' ')).toMatch(/feriados de tu cantón/i)
    expect(result.detalles.join(' ')).not.toMatch(/MISSING_LOCAL_HOLIDAY_COVERAGE|IVA_MENSUAL/)
  })

  it('confirms when an older deadline was recalculated with a versioned calendar', () => {
    const result = mensajeGeneracion({
      created_count: 0,
      recalculated_count: 1,
      existing_count: 0,
      skipped: [],
    })

    expect(result.resumen).toMatch(/actualizamos/i)
    expect(result.resumen).toContain('1 obligación')
  })
})
