import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CompanySimulation } from '@/api/simulations'
import { proporcionCosto, ResultadosSimulacion } from './ResultadosSimulacion'

vi.mock('@/portal/components/AyudaInfo', () => ({
  AyudaInfo: () => null,
}))

const simulacion = {
  id: 'sim-1',
  empresa_id: 'company-1',
  escenario_id: 'scenario-1',
  codigo_escenario: 'AUMENTO_VENTAS',
  nombre_escenario: 'Aumento de ventas',
  categoria_escenario: 'FINANCIERO',
  created_at: '2026-12-01T12:00:00Z',
  completed_at: '2026-12-01T12:00:00Z',
  inputs: [
    { id: 'i1', codigo: 'mesesSimular', nombre: 'Meses a simular', tipo_dato: 'NUMERO', unidad: 'meses', value: '12', valor_minimo: '1', valor_maximo: '24', obligatoria: true },
  ],
  results: [
    { id: 'r1', codigo: 'INGRESO_ADICIONAL', nombre: 'Ingreso adicional', tipo_resultado: 'MONEDA', unidad: 'USD', value: '500', formula_sha256: 'a', formula_validada: true, version_formula: 1, nivel_riesgo: null, explicacion: 'Ingresos proyectados.', recomendacion: null },
    { id: 'r2', codigo: 'COSTO_TOTAL', nombre: 'Costo total', tipo_resultado: 'MONEDA', unidad: 'USD', value: '1500', formula_sha256: 'b', formula_validada: true, version_formula: 1, nivel_riesgo: null, explicacion: 'Costos proyectados.', recomendacion: null },
    { id: 'r3', codigo: 'IMPACTO_NETO', nombre: 'Impacto neto', tipo_resultado: 'MONEDA', unidad: 'USD', value: '-1000', formula_sha256: 'c', formula_validada: true, version_formula: 1, nivel_riesgo: null, explicacion: 'Ingreso menos costo.', recomendacion: null },
  ],
  baseline_comparison_status: 'NOT_CONFIGURED',
  baseline_comparison: null,
  base_financiera: null,
  disclaimer: 'Resultado orientativo.',
  parametros_sistema: [],
} as unknown as CompanySimulation

describe('ResultadosSimulacion', () => {
  it('no recorta el costo que supera el ingreso y comunica el neto con una escala común', () => {
    render(<ResultadosSimulacion simulacion={simulacion} onVolver={() => {}} />)

    expect(screen.queryByText(/% del ingreso/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Te queda:/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/supera al ingreso adicional en/)).toHaveLength(2)

    const chart = screen.getByRole('region', { name: '¿Compensa el escenario?' })
    expect(within(chart).getByRole('img', { name: /Ingreso adicional:.*500/ })).toBeInTheDocument()
    expect(within(chart).getByRole('img', { name: /Costo total:.*1\.500/ })).toBeInTheDocument()
    expect(within(chart).getByRole('img', { name: /Impacto neto:.*1\.000/ })).toBeInTheDocument()
  })

  it('calcula el porcentaje solo cuando hay ingreso positivo y datos válidos', () => {
    const conMontos = (ingreso: string, costo: string) => simulacion.results.map((resultado) => ({
      ...resultado,
      value: resultado.codigo === 'INGRESO_ADICIONAL'
        ? ingreso
        : resultado.codigo === 'COSTO_TOTAL'
          ? costo
          : resultado.value,
    }))

    expect(proporcionCosto(conMontos('100', '30'))?.pct).toBe(30)
    expect(proporcionCosto(conMontos('0', '30'))).toBeNull()
    expect(proporcionCosto(conMontos('100', '-1'))).toBeNull()
    expect(proporcionCosto(conMontos('sin dato', '30'))).toBeNull()
    expect(proporcionCosto(simulacion.results.filter((resultado) => resultado.codigo !== 'COSTO_TOTAL'))).toBeNull()
  })
})
