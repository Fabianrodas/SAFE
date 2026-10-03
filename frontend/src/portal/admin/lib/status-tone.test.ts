import { describe, expect, it } from 'vitest'
import { getAdminStatusTone } from './status-tone'

describe('getAdminStatusTone', () => {
  it.each([
    ['ACTIVO', 'success'],
    ['publicado', 'success'],
    ['EN_REVISION', 'warning'],
    ['BORRADOR', 'warning'],
    ['SUSPENDIDA', 'danger'],
    ['DEROGADA', 'danger'],
    ['ABIERTA', 'info'],
    ['OCULTO', 'info'],
    ['DESCONOCIDO', 'neutral'],
  ])('%s → %s', (status, tone) => {
    expect(getAdminStatusTone(status)).toBe(tone)
  })

  it('INACTIVO resulta success porque contiene ACTIVO (se conserva el orden actual de reglas)', () => {
    // Documenta el comportamiento existente: success se evalúa primero y "INACTIVO" contiene "ACTIVO".
    expect(getAdminStatusTone('INACTIVO')).toBe('success')
  })
})
