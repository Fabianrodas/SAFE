/**
 * Datos ficticios del modo Tour con el mismo formato de `/dashboard` y `/diagnostic`,
 * para que el Tour use exactamente el mismo camino de render que una empresa real.
 */
import type { CompanyDashboard, CompanyDiagnostic, FinancialPeriodView } from '@/api/public'

function fechaRelativa(hoy: Date, dias: number): string {
  const fecha = new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias))
  return fecha.toISOString().slice(0, 10)
}

function mesRelativo(hoy: Date, meses: number): string {
  const fecha = new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth() + meses, 1))
  return fecha.toISOString().slice(0, 10)
}

const INGRESOS = [39800, 41200, 40500, 43900, 45100, 44600, 46300, 48230]
const GASTOS = [30100, 30900, 31200, 32400, 33000, 33300, 34100, 35020]

export function dashboardTour(hoy: Date): CompanyDashboard {
  const trend = INGRESOS.map((ingreso, i) => ({
    period: mesRelativo(hoy, i - INGRESOS.length),
    income: ingreso.toFixed(2),
    expenses: GASTOS[i]!.toFixed(2),
    net_income: (ingreso - GASTOS[i]!).toFixed(2),
    income_previous_year: (ingreso * 0.92).toFixed(2),
  }))
  const iva = {
    id: 'tour-iva', name: 'Declaración de IVA', period: mesRelativo(hoy, -1),
    due_date: fechaRelativa(hoy, 5), estimated_amount: '1240.00', status: 'PROXIMA',
  }
  return {
    company_id: 'tour',
    financial: {
      has_data: true,
      latest_period: trend[trend.length - 1]!.period,
      latest_data_quality: 'CIERRE_CONFIRMADO',
      trend,
    },
    kpis: {
      monthly_income: '48230.00',
      income_change_percent: '8.70',
      working_capital: '112540.00',
      next_obligation: iva,
    },
    indicators: [],
    obligations: {
      outstanding_count: 2,
      upcoming_count: 1,
      items: [
        iva,
        { id: 'tour-anticipo', name: 'Anticipo Impuesto a la Renta', period: mesRelativo(hoy, -2), due_date: fechaRelativa(hoy, -6), estimated_amount: '960.00', status: 'VENCIDA' },
        { id: 'tour-retencion', name: 'Retención en la fuente', period: mesRelativo(hoy, -1), due_date: fechaRelativa(hoy, 14), estimated_amount: '310.00', status: 'PENDIENTE' },
      ],
    },
  } as CompanyDashboard
}

/** Comparación ficticia coherente con la serie del Tour: el año anterior vendió 8 % menos. */
export function vistaTour(vista: FinancialPeriodView['vista'], hoy: Date): FinancialPeriodView {
  const corte = mesRelativo(hoy, -1)
  const meses = vista === 'MES' ? 1 : vista === 'MAT' ? 12 : Number(corte.slice(5, 7))
  const desde = (fin: number) => mesRelativo(hoy, fin - meses + 1)
  const ultimos = (serie: number[]) => Array.from({ length: meses }, (_, i) => serie[Math.max(0, serie.length - 1 - i)]!)
    .reduce((total, valor) => total + valor, 0)
  const ingresos = ultimos(INGRESOS)
  const utilidad = ingresos - ultimos(GASTOS)
  const monto = (codigo: FinancialPeriodView['montos'][number]['codigo'], actual: number, anterior: number) => ({
    codigo, mejor_si_mayor: true, actual: actual.toFixed(2), anterior: anterior.toFixed(2),
    variacion: (actual - anterior).toFixed(2), variacion_porcentual: ((actual - anterior) / anterior).toFixed(6),
  })
  return {
    vista,
    actual: { desde: desde(-1), hasta: corte, disponible: true, meses_faltantes: [], valores: {} },
    referencia: { desde: desde(-13), hasta: mesRelativo(hoy, -13), disponible: true, meses_faltantes: [], valores: {} },
    montos: [
      monto('INGRESOS', ingresos, ingresos * 0.92),
      monto('UTILIDAD_NETA', utilidad, utilidad * 0.95),
      monto('CAPITAL_TRABAJO', 112540, 104200),
    ],
    indicadores: [],
  }
}

const EVIDENCIA: [string, string, string, string, string, string][] = [
  ['LIQ_01', 'LIQUIDEZ', 'Liquidez corriente', 'RATIO', '1.800000', 'VERDE'],
  ['LIQ_02', 'LIQUIDEZ', 'Prueba ácida', 'RATIO', '0.920000', 'AMARILLO'],
  ['SOL_01', 'SOLVENCIA', 'Endeudamiento del activo', 'PORCENTAJE', '0.420000', 'AMARILLO'],
  ['SOL_02', 'SOLVENCIA', 'Endeudamiento patrimonial', 'RATIO', '0.840000', 'VERDE'],
  ['SOL_06', 'SOLVENCIA', 'Cobertura de intereses', 'RATIO', '4.100000', 'VERDE'],
  ['GES_01', 'GESTION', 'Rotación de cartera', 'RATIO', '9.200000', 'VERDE'],
  ['GES_04', 'GESTION', 'Periodo medio de cobranza', 'DIAS', '39.000000', 'AMARILLO'],
  ['GES_06', 'GESTION', 'Impacto de gastos de administración y ventas', 'PORCENTAJE', '0.180000', 'VERDE'],
  ['REN_02', 'RENTABILIDAD', 'Margen bruto', 'PORCENTAJE', '0.380000', 'VERDE'],
  ['REN_04', 'RENTABILIDAD', 'Margen neto', 'PORCENTAJE', '0.113000', 'VERDE'],
  ['REN_08', 'RENTABILIDAD', 'ROE', 'PORCENTAJE', '0.096000', 'AMARILLO'],
  ['REN_09', 'RENTABILIDAD', 'ROA', 'PORCENTAJE', '0.024000', 'ROJO'],
]

export function diagnosticoTour(hoy: Date): CompanyDiagnostic {
  return {
    company_id: 'tour',
    status: 'REGLAS_NO_VALIDADA',
    financial_record: { id: 'tour-registro', periodo: mesRelativo(hoy, -1), version: 1 },
    score: null,
    score_label: null,
    factors: [],
    semaphore_counts: {
      verde: EVIDENCIA.filter((e) => e[5] === 'VERDE').length,
      amarillo: EVIDENCIA.filter((e) => e[5] === 'AMARILLO').length,
      rojo: EVIDENCIA.filter((e) => e[5] === 'ROJO').length,
      no_disponible: 0,
      no_interpretable: 0,
    },
    methodology: { version: 1, validated: false, approved_at: null },
    coverage: { available_indicators: EVIDENCIA.length, total_indicators: EVIDENCIA.length, percentage: '100.00' },
    strengths: [],
    risks: [],
    recommendations: [],
    professional_review_required: null,
    professional_review_status: 'NOT_CONFIGURED',
    evidence: EVIDENCIA.map(([codigo, factor, nombre, unidad, valor, semaforo]) => ({
      id: `tour-${codigo}`, codigo, factor, nombre, unidad, valor, semaforo, estado_calculo: 'CALCULADO', formula_version: '1.0', formula: 'Datos ficticios del modo Tour',
    })),
    disclaimer: 'Datos ficticios y referenciales del modo Tour; no sustituye asesoría profesional.',
  } as CompanyDiagnostic
}
