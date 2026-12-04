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
      concept({ codigo: 'INVENTARIOS', nombre: 'Inventarios', bloque: 'ACTIVO', obligatorio: true, regla_validacion: { min: 0 } }),
      concept({ codigo: 'GASTO_ID', nombre: 'I+D configurado', bloque: 'COMPLEMENTARIO' }),
    ])

    expect(fields[2]).toEqual([{
      key: 'inventarios', codigo: 'INVENTARIOS', label: 'Inventarios',
      tipoDato: 'NUMERICO', unidad: 'USD', obligatorio: true, min: 0,
    }])
    expect(fields[9]).toEqual([
      {
        key: 'capex', codigo: 'CAPEX', label: 'CAPEX ajustado', tipoDato: 'NUMERICO',
        unidad: 'USD', obligatorio: false, min: 0,
      },
      {
        key: 'gastoID', codigo: 'GASTO_ID', label: 'I+D configurado', tipoDato: 'NUMERICO',
        unidad: 'USD', obligatorio: false,
      },
    ])
  })

  it('omits inactive or cluster-unavailable concepts absent from the server schema', () => {
    const fields = camposPorEsquema([
      concept({ codigo: 'EFECTIVO', nombre: 'Efectivo desde DB', bloque: 'ACTIVO' }),
    ])
    expect(fields[2]).toEqual([{
      key: 'efectivoEquivalentes', codigo: 'EFECTIVO', label: 'Efectivo desde DB',
      tipoDato: 'NUMERICO', unidad: 'USD', obligatorio: false,
    }])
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
    ])).toEqual({ EFECTIVO: '1234.50', CAPEX: '1.2500' })
  })

  it('preserves closed-period and no-activity quality metadata from the server', () => {
    const record = registroDesdeBorrador({
      id: 'closed-no-activity', periodo: '2026-10-01', version: 1, observaciones: null,
      valores: { EFECTIVO: '100.00' }, periodo_cerrado: true,
      sin_actividad: true, calidad_datos: 'SIN_ACTIVIDAD_CONFIRMADA',
      cierre_completo: true,
    })
    expect(record.periodoCerrado).toBe(true)
    expect(record.sinActividad).toBe(true)
    expect(record.cierreCompleto).toBe(true)
    expect(record.calidadDatos).toBe('SIN_ACTIVIDAD_CONFIRMADA')
  })

  it('preserves an incomplete legacy close marker from the server', () => {
    const record = registroDesdeBorrador({
      id: 'legacy-incomplete', periodo: '2026-10-01', version: 1, observaciones: null,
      valores: { EFECTIVO: '100.00' }, periodo_cerrado: true,
      cierre_completo: false, calidad_datos: 'CIERRE_INCOMPLETO',
    })

    expect(record.cierreCompleto).toBe(false)
    expect(record.calidadDatos).toBe('CIERRE_INCOMPLETO')
  })

  it('preserves retired concept codes and maps all advertised input types', () => {
    const fields = camposPorEsquema([
      concept({
        codigo: 'TASA_PERSONALIZADA',
        nombre: 'Tasa personalizada',
        bloque: 'COMPLEMENTARIO',
        tipo_dato: 'PORCENTAJE',
        unidad: '%',
        obligatorio: true,
        regla_validacion: { min: 0, max: 100 },
      }),
      concept({
        codigo: 'NOTA_INTERNA',
        nombre: 'Nota del periodo',
        bloque: 'COMPLEMENTARIO',
        tipo_dato: 'TEXTO',
        unidad: null,
        regla_validacion: { max_length: 120 },
      }),
    ])
    expect(fields[9]).toEqual([
      {
        key: 'tasaPersonalizada',
        codigo: 'TASA_PERSONALIZADA',
        label: 'Tasa personalizada',
        tipoDato: 'PORCENTAJE',
        unidad: '%',
        obligatorio: true,
        min: 0,
        max: 100,
      },
      {
        key: 'notaInterna',
        codigo: 'NOTA_INTERNA',
        label: 'Nota del periodo',
        tipoDato: 'TEXTO',
        unidad: null,
        obligatorio: false,
        maxLength: 120,
      },
    ])

    const record = registroDesdeBorrador({
      id: 'draft-retired',
      periodo: '2026-08-01',
      version: 1,
      revision_borrador: 4,
      observaciones: null,
      valores: {
        EFECTIVO: '0.00',
        TASA_RETIRADA: '8.5',
        NOTA_RETIRADA: 'Valor historico',
      },
    })
    expect(record.valores).toEqual({
      EFECTIVO: '0.00',
      TASA_RETIRADA: '8.5',
      NOTA_RETIRADA: 'Valor historico',
    })
    expect(record.revisionBorrador).toBe(4)
    expect(valoresDesdeRegistro(record, [
      concept({ codigo: 'EFECTIVO', nombre: 'Efectivo', bloque: 'ACTIVO' }),
    ])).toEqual(record.valores)
  })
})
