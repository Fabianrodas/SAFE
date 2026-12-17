import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FinancialPeriodView } from '@/api/public'
import { BarraVista } from './BarraVista'
import { comparacionDeVista } from './comparacion'
import { deltaConteo, deltaDe, notaComparacion, notaDe, textoRango, textoRangoDias } from './periodos'
import { useVista } from './useVista'

vi.mock('@/portal/components/AyudaInfo', () => ({ AyudaInfo: () => null }))

const datos = (cambios: Partial<FinancialPeriodView> = {}): FinancialPeriodView => ({
  vista: 'MAT',
  actual: { desde: '2025-12-01', hasta: '2026-11-01', disponible: true, meses_faltantes: [], valores: {} },
  referencia: { desde: '2024-12-01', hasta: '2025-11-01', disponible: true, meses_faltantes: [], valores: {} },
  montos: [],
  indicadores: [],
  ...cambios,
})

describe('textos de periodo', () => {
  it('resume mes, año a la fecha y 12 meses', () => {
    expect(textoRango('2025-11-01', '2025-11-01')).toBe('nov 2025')
    expect(textoRango('2025-01-01', '2025-11-01')).toBe('ene–nov 2025')
    expect(textoRango('2024-12-01', '2025-11-01')).toBe('dic 2024–nov 2025')
    expect(textoRangoDias('2025-12-01', '2025-12-16')).toBe('1–16 dic 2025')
    expect(textoRangoDias('2025-01-01', '2025-12-16')).toBe('1 ene–16 dic 2025')
  })

  it('dice qué se compara o qué falta, sin mostrar parciales', () => {
    expect(notaDe(datos()).texto).toBe('dic 2025–nov 2026 frente a dic 2024–nov 2025.')
    const meses = ['2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01']
    const falta = datos({ actual: { ...datos().actual, disponible: false, meses_faltantes: meses } })
    expect(notaDe(falta)).toEqual({ texto: 'Te faltan 6 meses para ver el MAT: dic 2025, ene 2026, feb 2026 y 3 más.', tono: 'aviso' })
    expect(notaComparacion(falta)?.texto).toContain('Periodo B: Te faltan 6 meses')
    expect(notaComparacion(datos())).toBeNull()
    const sinAnterior = datos({ referencia: { ...datos().referencia, disponible: false, meses_faltantes: meses } })
    expect(notaDe(sinAnterior).texto).toBe('dic 2025–nov 2026. Sin datos completos de dic 2024–nov 2025 para comparar.')
  })
})

describe('cambios', () => {
  it('el color depende de si subir es bueno', () => {
    const ref = datos().referencia
    expect(deltaDe('10', '0.1', false, ref)).toMatchObject({ valor: 10, porcentaje: 0.1, favorable: false })
    expect(deltaDe('-10', null, false, ref)).toMatchObject({ porcentaje: null, favorable: true })
    expect(deltaDe(null, null, true, ref)).toBeNull()
    expect(deltaConteo(3, null, 'x')).toBeNull()
    expect(deltaConteo(3, 3, 'x')).toMatchObject({ valor: 0, favorable: null })
  })

  it('adapta los indicadores acumulados sin atribuirles un semáforo', () => {
    const comparacion = comparacionDeVista(datos({ indicadores: [{
      codigo: 'REN_04', factor: 'RENTABILIDAD', nombre: 'Margen neto', unidad: 'PORCENTAJE', mejor_si_mayor: true,
      formula: 'A / B', version_formula: '1', actual: '0.3', estado_actual: 'CALCULADO', anterior: '0.2',
      estado_anterior: 'CALCULADO', comparable: true, motivo_no_comparable: null, variacion: '0.1', variacion_porcentual: '0.5',
    }] }))
    expect(comparacion.indicadores[0]).toMatchObject({ a: { valor: '0.2', semaforo: null }, b: { valor: '0.3' }, variacion: '0.1', benchmark: null })
  })
})

describe('selector', () => {
  beforeEach(() => localStorage.clear())

  it('recuerda la última vista elegida e ignora valores dañados', () => {
    function Prueba() {
      const [vista, setVista] = useVista()
      return <BarraVista vista={vista} onCambio={setVista} />
    }
    const { unmount } = render(<Prueba />)
    expect(screen.getByRole('radio', { name: 'Mes' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'YTD' }))
    unmount()
    render(<Prueba />)
    expect(screen.getByRole('radio', { name: 'YTD' })).toBeChecked()
    localStorage.setItem('safe.portal.vista', 'SEMANA')
    expect(renderHook(() => useVista()).result.current[0]).toBe('MES')
  })
})
