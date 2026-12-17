import { describe, expect, it } from 'vitest'
import type { CompanyDashboard, CompanyDiagnostic, FinancialPeriodView } from '@/api/public'
import {
  aUnidad,
  celdasSemaforo,
  diasHasta,
  kpisDashboard,
  obligacionesDashboard,
  saludFinanciera,
  tendenciaFinanciera,
} from './modelo'

const HOY = new Date(2026, 10, 25) // 25 nov 2026, hora local

const dashboard: CompanyDashboard = {
  company_id: 'c1',
  financial: {
    has_data: true,
    latest_period: '2026-10-01',
    latest_data_quality: 'CIERRE_CONFIRMADO',
    trend: [
      { period: '2026-10-01', income: '52200.00', expenses: '37200.00', net_income: '15500.00', income_previous_year: '48000.00' },
      { period: '2026-09-01', income: '51000.00', expenses: '36700.00', net_income: '14800.00', income_previous_year: null },
    ],
  },
  kpis: {
    monthly_income: '52200.00',
    income_change_percent: '2.35',
    working_capital: '19200.00',
    next_obligation: { id: 'o1', name: 'Declaración de IVA', period: '2026-10-01', due_date: '2026-11-20', estimated_amount: '390.00', status: 'VENCIDA' },
  },
  indicators: [],
  obligations: {
    outstanding_count: 2,
    upcoming_count: 1,
    items: [
      { id: 'o2', name: 'Declaración de IVA', period: '2026-11-01', due_date: '2026-12-03', estimated_amount: '420.00', status: 'PROXIMA' },
      { id: 'o1', name: 'Declaración de IVA', period: '2026-10-01', due_date: '2026-11-20', estimated_amount: '390.00', status: 'VENCIDA' },
    ],
  },
} as CompanyDashboard

const diagnostico = (parcial: Partial<CompanyDiagnostic> = {}): CompanyDiagnostic => ({
  company_id: 'c1',
  status: 'REGLAS_NO_VALIDADA',
  financial_record: { id: 'r1', periodo: '2026-10-01', version: 1 },
  score: null,
  coverage: { available_indicators: 3, total_indicators: 4, percentage: '75.00' },
  strengths: [],
  risks: [],
  recommendations: [],
  professional_review_required: null,
  professional_review_status: 'NOT_CONFIGURED',
  evidence: [
    { id: 'e1', codigo: 'LIQ_01', factor: 'LIQUIDEZ', nombre: 'Liquidez corriente', unidad: 'RATIO', valor: '3.109890', semaforo: 'VERDE', formula_version: '1.0', formula: 'A / B' },
    { id: 'e2', codigo: 'SOL_04', factor: 'SOLVENCIA', nombre: 'Endeudamiento a corto plazo', unidad: 'PORCENTAJE', valor: '0.517045', semaforo: 'AMARILLO', formula_version: '1.0', formula: 'A / B' },
    { id: 'e3', codigo: 'GES_04', factor: 'GESTION', nombre: 'Periodo medio de cobranza', unidad: 'DIAS', valor: '62.231801', semaforo: 'ROJO', formula_version: '1.0', formula: 'A / B' },
    { id: 'e4', codigo: 'REN_01', factor: 'RENTABILIDAD', nombre: 'Rentabilidad del activo', unidad: 'PORCENTAJE', valor: null, semaforo: 'VERDE', formula_version: '1.0', formula: 'A / B' },
  ],
  disclaimer: 'Resumen informativo.',
  ...parcial,
}) as CompanyDiagnostic

const plano = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ')

describe('tendenciaFinanciera', () => {
  it('ordena por periodo y asigna el color por entidad', () => {
    const { periodos, series } = tendenciaFinanciera(dashboard)
    expect(periodos).toEqual(['2026-09-01', '2026-10-01'])
    expect(series.map((s) => [s.id, s.color])).toEqual([['ingresos', 'series-1'], ['gastos', 'series-2'], ['utilidad', 'series-3']])
    expect(series[0]!.valores).toEqual([51000, 52200])
  })
})

const vista = (tipo: FinancialPeriodView['vista'], actual: string, anterior: string | null): FinancialPeriodView => {
  const cambio = anterior === null ? null : Number(actual) - Number(anterior)
  return {
    vista: tipo,
    actual: { desde: '2026-10-01', hasta: '2026-10-01', disponible: true, meses_faltantes: [], valores: {} },
    referencia: { desde: '2025-10-01', hasta: '2025-10-01', disponible: anterior !== null, meses_faltantes: [], valores: {} },
    montos: [{
      codigo: 'INGRESOS', mejor_si_mayor: true, actual, anterior,
      variacion: cambio === null ? null : String(cambio),
      variacion_porcentual: cambio === null ? null : String(cambio / Number(anterior)),
    }],
    indicadores: [],
  }
}

describe('kpisDashboard', () => {
  const kpis = kpisDashboard(dashboard, HOY, 'MES', vista('MES', '52200.00', '48000.00'))

  it('compara ingresos y utilidad con el año anterior según la vista', () => {
    expect(kpis[0]).toMatchObject({ titulo: 'Ingresos del mes', valor: 52200, delta: { valor: 4200, porcentaje: 0.0875, favorable: true, referencia: 'oct 2025' } })
    expect(kpis[1]).toMatchObject({ titulo: 'Utilidad neta', valor: 15500, delta: null })
    const mat = kpisDashboard(dashboard, HOY, 'MAT', vista('MAT', '600000.00', null))
    expect(mat[0]).toMatchObject({ titulo: 'Ingresos MAT', valor: 600000, delta: null })
    expect(mat[1]!.valor).toBeNull()
  })

  it('marca una obligación vencida con días transcurridos y semáforo rojo', () => {
    expect(kpis[3]).toMatchObject({ titulo: 'Obligación vencida', valor: 5, unidad: 'DIAS', semaforo: 'ROJO' })
    expect(plano(kpis[3]!.subtitulo!)).toBe('Venció hace 5 días · Declaración de IVA · 20 nov 2026')
  })

  it('sin datos no inventa valores', () => {
    const vacio = {
      ...dashboard,
      financial: { has_data: false, latest_period: null, latest_data_quality: null, trend: [] },
      kpis: { monthly_income: null, income_change_percent: null, working_capital: null, next_obligation: null },
    } as CompanyDashboard
    const k = kpisDashboard(vacio, HOY)
    expect(k.map((x) => x.valor)).toEqual([null, null, null, null])
    expect(k[0]!.delta).toBeNull()
    expect(k[3]!.subtitulo).toBe('No hay obligaciones próximas registradas')
  })
})

describe('diasHasta', () => {
  it('cuenta días calendario sin depender de la hora', () => {
    expect(diasHasta('2026-11-25', new Date(2026, 10, 25, 23, 59))).toBe(0)
    expect(diasHasta('2026-12-03', HOY)).toBe(8)
    expect(diasHasta('2026-11-20', HOY)).toBe(-5)
  })
})

describe('semáforo y salud', () => {
  it('formatea cada indicador por su unidad (H18) y trata el valor nulo como sin dato', () => {
    const celdas = celdasSemaforo(diagnostico())
    expect(celdas.map((c) => plano(c.valorFormateado))).toEqual(['3,11 veces', '51,7 %', '62 días', '—'])
    expect(celdas[3]!.semaforo).toBe('NO_DISPONIBLE')
  })

  it('sin reglas validadas cuenta el semáforo y no muestra puntaje (H13)', () => {
    const salud = saludFinanciera(diagnostico({ score: '89' }))
    expect(salud.estado).toBe('REGLAS_NO_VALIDADA')
    expect(salud.puntaje).toBeNull()
    expect(salud.conteo).toEqual({ VERDE: 1, AMARILLO: 1, ROJO: 1, NO_DISPONIBLE: 1, NO_INTERPRETABLE: 0 })
  })

  it('muestra el puntaje, la etiqueta y los factores solo cuando el backend lo calculó', () => {
    const salud = saludFinanciera(diagnostico({
      status: 'CALCULADO',
      score: '89.40',
      score_label: 'Saludable',
      factors: [{ factor: 'LIQUIDEZ', score: '100.00', weight: '0.25' }, { factor: 'GESTION', score: '71.00', weight: '0.20' }],
    }))
    expect(salud).toMatchObject({ estado: 'CALCULADO', puntaje: 89.4, etiqueta: 'Saludable' })
    expect(salud.factores).toEqual([{ factor: 'LIQUIDEZ', puntaje: 100 }, { factor: 'GESTION', puntaje: 71 }])
  })

  it('usa el conteo del semáforo que calcula el backend', () => {
    const salud = saludFinanciera(diagnostico({ semaphore_counts: { verde: 17, amarillo: 5, rojo: 1, no_disponible: 0, no_interpretable: 0 } }))
    expect(salud.conteo).toEqual({ VERDE: 17, AMARILLO: 5, ROJO: 1, NO_DISPONIBLE: 0, NO_INTERPRETABLE: 0 })
    expect(salud.factores).toEqual([])
  })

  it('sin registro financiero queda en SIN_DATOS', () => {
    expect(saludFinanciera(diagnostico({ status: 'NO_FINANCIAL_DATA', evidence: [] })).estado).toBe('SIN_DATOS')
    expect(saludFinanciera(null).estado).toBe('SIN_DATOS')
  })

  it('traduce las unidades de la base', () => {
    expect(['RATIO', 'VECES', 'PORCENTAJE', 'DIAS', null].map(aUnidad)).toEqual(['VECES', 'VECES', 'PORCENTAJE', 'DIAS', 'NUMERO'])
  })
})

describe('obligacionesDashboard', () => {
  it('ordena por urgencia: primero lo vencido', () => {
    const lista = obligacionesDashboard(dashboard, HOY)
    expect(lista.map((o) => [o.id, o.dias, o.estado])).toEqual([['o1', -5, 'VENCIDA'], ['o2', 8, 'PROXIMA']])
  })
})
