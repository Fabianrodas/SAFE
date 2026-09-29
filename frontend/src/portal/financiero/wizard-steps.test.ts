import { describe, expect, it } from 'vitest'
import type { FinancialConceptInput } from '@/api/public'
import { camposPorEsquema, registroDesdeBorrador, valoresDesdeRegistro } from './wizard-steps'

function concept(overrides: Partial<FinancialConceptInput> & Pick<FinancialConceptInput, 'codigo' | 'bloque' | 'nombre'>): FinancialConceptInput {
  return {
    id: `id-${overrides.codigo}`,
    descripcion: null,
    tipo_dato: 'NUMERICO',
    unidad: 'USD',
    obligatorio: false,
    regla_validacion: {},
    orden_visualizacion: 10,
    ...overrides,
  }
}

describe('financial wizard schema mapping', () => {
  it('groups backend concepts by block and applies server labels and validation rules', () => {
    const fields = camposPorEsquema([
      concept({ codigo: 'CAPEX', nombre: 'CAPEX ajustado', bloque: 'COMPLEMENTARIO', regla_validacion: { min: 0 } }),
      concept({ codigo: 'INVENTARIOS', nombre: 'Inventarios', bloque: 'ACTIVO', obligatorio: true }),
      concept({ codigo: 'GASTO_ID', nombre: 'I+D configurado', bloque: 'COMPLEMENTARIO' }),
    ])

    expect(fields[2]).toEqual([{ key: 'inventarios', label: 'Inventarios' }])
    expect(fields[9]).toEqual([
      { key: 'capex', label: 'CAPEX ajustado', min: 0 },
      { key: 'gastoID', label: 'I+D configurado' },
    ])
  })

  it('omits inactive or cluster-unavailable concepts absent from the server schema', () => {
    const fields = camposPorEsquema([
      concept({ codigo: 'EFECTIVO', nombre: 'Efectivo desde DB', bloque: 'ACTIVO' }),
    ])
    expect(fields[2]).toEqual([{ key: 'efectivoEquivalentes', label: 'Efectivo desde DB' }])
    expect(fields[9]).toEqual([])
  })

  it('maps persisted decimal values back into the wizard and serializes them as strings', () => {
    const record = registroDesdeBorrador({
      id: 'draft-1', periodo: '2026-08-01', version: 2, observaciones: null,
      valores: { EFECTIVO: '1234.50', CAPEX: '1.2500' },
    })
    expect(record.efectivoEquivalentes).toBe(1234.5)
    expect(record.capex).toBe(1.25)
    expect(record.estado).toBe('BORRADOR')
    expect(valoresDesdeRegistro(record, [
      concept({ codigo: 'EFECTIVO', nombre: 'Efectivo', bloque: 'ACTIVO' }),
      concept({ codigo: 'CAPEX', nombre: 'CAPEX', bloque: 'COMPLEMENTARIO' }),
    ])).toEqual({ EFECTIVO: '1234.5', CAPEX: '1.25' })
  })
})
