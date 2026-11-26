import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useTemaPreferencia } from './useTemaPreferencia'

const TEMA_KEY = 'safe.portal.tema'
const PRIMER_TOUR_KEY = 'safe.portal.tour-inicial.persona-nueva'

describe('useTemaPreferencia', () => {
  beforeEach(() => {
    localStorage.clear()
    document.body.innerHTML = '<div id="portal-shell"></div>'
  })

  it('inicia el primer recorrido en claro y luego permite guardar el tema elegido', async () => {
    localStorage.setItem(TEMA_KEY, 'oscuro')

    const { result } = renderHook(() => useTemaPreferencia(PRIMER_TOUR_KEY))

    expect(result.current[0]).toBe('claro')
    await waitFor(() => expect(localStorage.getItem(PRIMER_TOUR_KEY)).toBe('1'))
    expect(localStorage.getItem(TEMA_KEY)).toBe('claro')
    expect(document.getElementById('portal-shell')).not.toHaveClass('dark')

    act(() => result.current[1]('oscuro'))
    await waitFor(() => expect(document.getElementById('portal-shell')).toHaveClass('dark'))
    expect(localStorage.getItem(TEMA_KEY)).toBe('oscuro')
  })
})
