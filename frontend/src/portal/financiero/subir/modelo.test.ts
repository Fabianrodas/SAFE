import { describe, expect, it } from 'vitest'
import { estadoDelMes, GRUPOS, valoresDelMes, type MesImportado, type Valores } from './modelo'

const REQUERIDOS = GRUPOS.flatMap((grupo) => grupo.rubros.map((rubro) => rubro.codigo))
const mes = (cambios: Partial<MesImportado> = {}): MesImportado => ({
  periodo: '2026-10-01', cerrado: true, registro: 'NINGUNO', valores: {}, valores_guardados: {},
  utilidad_leida: null, utilidad_archivo: null, meses_previos_faltantes: [], ...cambios,
})
const completos = (cambios: Valores = {}): Valores => ({
  ...Object.fromEntries(REQUERIDOS.map((codigo) => [codigo, '0'])),
  EFECTIVO: '100.10', CAPITAL_SOCIAL: '100.10', INGRESOS_OPERACIONALES: '50', COSTO_VENTAS: '20', ...cambios,
})

describe('meses importados', () => {
  it('tiene los 21 rubros que cierran un mes', () => {
    expect(REQUERIDOS).toHaveLength(21)
  })

  it('da por listo un mes completo y cuadrado', () => {
    expect(estadoDelMes(mes(), completos(), REQUERIDOS, 0)).toMatchObject({ listo: true, diferencia: 0, utilidad: 30, motivos: [] })
  })

  it('explica por qué no está listo', () => {
    const motivos = (valores: Valores, m = mes(), pendientes = 0) => estadoDelMes(m, valores, REQUERIDOS, pendientes).motivos
    expect(motivos(completos({ EFECTIVO: '300' }))).toEqual(['El balance no cuadra'])
    expect(motivos(completos({ INVENTARIOS: '' }))).toEqual(['Falta Inventarios'])
    expect(motivos(completos(), mes(), 2)).toEqual(['2 cuentas por asignar'])
    expect(motivos(completos({ COSTO_VENTAS: '-5' }))).toEqual(['Costo de ventas no puede ser negativo'])
    expect(motivos(completos(), mes({ cerrado: false }))).toEqual(['El mes todavía no termina'])
  })

  it('bloquea un acumulado sin los meses anteriores', () => {
    const estado = estadoDelMes(mes({ meses_previos_faltantes: ['2026-08-01', '2026-09-01'] }), {}, REQUERIDOS, 0)
    expect(estado).toMatchObject({ listo: false, bloqueado: true, diferencia: null, utilidad: null })
    expect(estado.motivos).toEqual(['Para separar este mes del acumulado faltan Agosto de 2026, Septiembre de 2026'])
  })

  it('reconoce cuando al patrimonio le falta la utilidad', () => {
    const estado = estadoDelMes(mes({ utilidad_leida: '30.00', utilidad_archivo: '45.00' }), completos({ EFECTIVO: '130.10' }), REQUERIDOS, 0)
    expect(estado.avisos).toHaveLength(2)
    expect(estado.avisos[1]).toContain('Resultados acumulados')
  })

  it('superpone lo guardado, el archivo, las correcciones y los ceros aceptados', () => {
    const m = mes({ valores_guardados: { EFECTIVO: '1', CAPITAL_SOCIAL: '9' }, valores: { EFECTIVO: '2', INVENTARIOS: '3' } })
    expect(valoresDelMes(m, { INVENTARIOS: '4' }, false, REQUERIDOS)).toEqual({ EFECTIVO: '2', CAPITAL_SOCIAL: '9', INVENTARIOS: '4' })
    expect(valoresDelMes(m, {}, true, ['COSTO_VENTAS']).COSTO_VENTAS).toBe('0')
  })
})
