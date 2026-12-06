import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearCompanyPlanIntent,
  getCompanyPlanIntent,
  rememberCompanyPlanIntent,
} from './planIntent'

describe('intención de plan para el onboarding', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  it('conserva un plan permitido entre páginas públicas y el tour', () => {
    rememberCompanyPlanIntent('CRECIMIENTO')

    expect(getCompanyPlanIntent()).toBe('CRECIMIENTO')
  })

  it('descarta códigos que el checkout de prueba no reconoce', () => {
    expect(rememberCompanyPlanIntent('PLAN_ESPECIAL')).toBe(false)
    expect(getCompanyPlanIntent()).toBeNull()
  })

  it('deja continuar con un plan válido si el navegador bloquea sessionStorage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'QuotaExceededError')
    })

    expect(rememberCompanyPlanIntent('CRECIMIENTO')).toBe(true)
    expect(getCompanyPlanIntent()).toBeNull()
  })

  it('permite borrar la intención después de confirmar el plan', () => {
    rememberCompanyPlanIntent('ESENCIAL')

    clearCompanyPlanIntent()

    expect(getCompanyPlanIntent()).toBeNull()
  })
})
