import { describe, expect, it } from 'vitest'
import type { HorarioDisponibilidad } from '@/portal/types'
import { validarBloqueHorario, validarDisponibilidad } from './calculo'

function block(start: string, end: string, mode: HorarioDisponibilidad['modalidad'] = 'VIRTUAL', day = 1) {
  return {
    id: `${day}-${start}`,
    colaboradorId: 'collaborator-1',
    diaSemana: day as HorarioDisponibilidad['diaSemana'],
    horaInicio: start,
    horaFin: end,
    modalidad: mode,
    activo: true,
  } satisfies HorarioDisponibilidad
}

describe('collaborator availability validation', () => {
  it('accepts adjacent half-open windows and legacy wildcard modalities', () => {
    expect(validarDisponibilidad([
      block('09:00', '10:00', 'VIRTUAL'), block('10:00', '11:00', 'PRESENCIAL'),
      block('09:00', '10:00', null, 2),
    ], 'AMBAS')).toBeNull()
  })

  it('rejects overlaps even when the windows use different modalities', () => {
    expect(validarDisponibilidad([
      block('09:00', '10:00', 'VIRTUAL'), block('09:30', '10:30', 'PRESENCIAL'),
    ], 'AMBAS')).toMatch(/solaparse/)
  })

  it('rejects an existing block that became incompatible with the profile', () => {
    expect(validarDisponibilidad([block('09:00', '10:00', 'VIRTUAL')], 'PRESENCIAL'))
      .toMatch(/compatible/)
  })

  it.each(['24:00', '09:60', '9:00', '09:00:00'])('rejects malformed wall time %s', (start) => {
    expect(validarBloqueHorario({ horaInicio: start, horaFin: '10:00' })).toMatch(/hora válida/)
  })
})
