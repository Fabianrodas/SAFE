/**
 * Traduce las respuestas de `/dashboard` y `/diagnostic` a props de la capa viz.
 * Funciones puras: toda la lógica del dashboard que vale la pena probar vive aquí.
 */
import { CalendarClock, Landmark, TrendingUp, Wallet } from 'lucide-react'
import type { CompanyDashboard, CompanyDiagnostic } from '@/api/public'
import type {
  ConteoSemaforo,
  EstadoObligacion,
  Factor,
  HealthHeroProps,
  KpiTileProps,
  SemaforoCelda,
  TrendSerie,
  UnidadValor,
} from '@/portal/viz'
import { aSemaforo, formatValor } from '@/portal/viz'

const MS_POR_DIA = 86_400_000
const FACTORES: Factor[] = ['LIQUIDEZ', 'SOLVENCIA', 'GESTION', 'RENTABILIDAD']

export function aNumero(valor: string | number | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

/** Unidades de la base (RATIO, VECES, PORCENTAJE, DIAS) a unidades de la capa viz. */
export function aUnidad(unidad: string | null | undefined): UnidadValor {
  switch (unidad) {
    case 'PORCENTAJE':
      return 'PORCENTAJE'
    case 'DIAS':
      return 'DIAS'
    case 'RATIO':
    case 'VECES':
      return 'VECES'
    default:
      return 'NUMERO'
  }
}

function aFactor(valor: string): Factor | null {
  return (FACTORES as string[]).includes(valor) ? (valor as Factor) : null
}

/** Días enteros desde `hoy` hasta una fecha ISO, en UTC para no depender de la zona horaria. */
export function diasHasta(fechaISO: string, hoy: Date): number {
  const [anio, mes, dia] = fechaISO.split('-').map(Number)
  const objetivo = Date.UTC(anio!, mes! - 1, dia!)
  const base = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  return Math.round((objetivo - base) / MS_POR_DIA)
}

const fechaCorta = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export function formatFecha(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-').map(Number)
  return fechaCorta.format(new Date(Date.UTC(anio!, mes! - 1, dia!))).replace('.', '')
}

/** Serie histórica de ingresos, gastos y utilidad: los colores siguen a la entidad, nunca al orden. */
export function tendenciaFinanciera(dashboard: CompanyDashboard): { periodos: string[]; series: TrendSerie[] } {
  const puntos = [...dashboard.financial.trend].sort((a, b) => a.period.localeCompare(b.period))
  return {
    periodos: puntos.map((p) => p.period),
    series: [
      { id: 'ingresos', nombre: 'Ingresos', color: 'series-1', valores: puntos.map((p) => aNumero(p.income)) },
      { id: 'gastos', nombre: 'Costos y gastos', color: 'series-2', valores: puntos.map((p) => aNumero(p.expenses)) },
      { id: 'utilidad', nombre: 'Utilidad neta', color: 'series-3', valores: puntos.map((p) => aNumero(p.net_income)) },
    ],
  }
}

/** Cambio entre los dos últimos valores con dato. Para ingresos y utilidad, subir es favorable. */
function deltaUltimo(valores: (number | null)[]): KpiTileProps['delta'] {
  const conDato = valores.filter((v): v is number => v !== null)
  if (conDato.length < 2) return null
  const ultimo = conDato[conDato.length - 1]!
  const previo = conDato[conDato.length - 2]!
  return { valor: ultimo - previo, favorable: ultimo === previo ? null : ultimo > previo }
}

export function kpisDashboard(dashboard: CompanyDashboard, hoy: Date): KpiTileProps[] {
  const { series } = tendenciaFinanciera(dashboard)
  const ingresos = series[0]!.valores
  const utilidad = series[2]!.valores
  const periodo = dashboard.financial.latest_period
  const etiquetaPeriodo = periodo ? `Cierre de ${formatFechaMes(periodo)}` : 'Sin registro financiero confirmado'

  const proxima = dashboard.kpis.next_obligation
  const dias = proxima ? diasHasta(proxima.due_date, hoy) : null
  const vencida = dias !== null && dias < 0

  return [
    {
      titulo: 'Ingresos del mes',
      valor: aNumero(dashboard.kpis.monthly_income),
      unidad: 'MONEDA',
      icon: Wallet,
      subtitulo: etiquetaPeriodo,
      delta: deltaUltimo(ingresos),
      serie: ingresos,
      href: '/app/financiero',
    },
    {
      titulo: 'Utilidad neta',
      valor: utilidad.filter((v): v is number => v !== null).pop() ?? null,
      unidad: 'MONEDA',
      icon: TrendingUp,
      subtitulo: etiquetaPeriodo,
      delta: deltaUltimo(utilidad),
      serie: utilidad,
      href: '/app/financiero',
    },
    {
      titulo: 'Capital de trabajo',
      valor: aNumero(dashboard.kpis.working_capital),
      unidad: 'MONEDA',
      icon: Landmark,
      subtitulo: 'Activo corriente menos pasivo corriente',
      href: '/app/indicadores',
    },
    {
      titulo: vencida ? 'Obligación vencida' : 'Próximo vencimiento',
      valor: dias === null ? null : Math.abs(dias),
      unidad: 'DIAS',
      icon: CalendarClock,
      subtitulo: proxima
        ? `${vencida ? 'Venció hace' : 'Faltan'} ${formatValor(Math.abs(dias!), 'DIAS')} · ${proxima.name} · ${formatFecha(proxima.due_date)}`
        : 'No hay obligaciones próximas registradas',
      semaforo: dias === null ? undefined : vencida ? 'ROJO' : dias <= 7 ? 'AMARILLO' : 'VERDE',
      href: '/app/obligaciones',
    },
  ]
}

const mesLargo = new Intl.DateTimeFormat('es-EC', { month: 'long', year: 'numeric', timeZone: 'UTC' })
function formatFechaMes(periodo: string): string {
  const [anio, mes] = periodo.split('-').map(Number)
  return mesLargo.format(new Date(Date.UTC(anio!, mes! - 1, 1)))
}

export function celdasSemaforo(diagnostico: CompanyDiagnostic | null): SemaforoCelda[] {
  if (!diagnostico) return []
  return diagnostico.evidence.flatMap((item) => {
    const factor = aFactor(item.factor)
    if (!factor) return []
    return [{
      codigo: item.codigo,
      nombre: item.nombre,
      factor,
      semaforo: item.estado_calculo === 'NO_INTERPRETABLE'
        ? 'NO_INTERPRETABLE'
        : aSemaforo(item.valor === null ? null : item.semaforo),
      valorFormateado: formatValor(aNumero(item.valor), aUnidad(item.unidad)),
    }]
  })
}

const ETIQUETAS_PUNTAJE = ['Saludable', 'Estable', 'En riesgo', 'Crítico'] as const

/**
 * Salud financiera tal como la calcula el backend: conteo, etiqueta y factores vienen
 * de `/diagnostic` (fuente única). Solo se cuenta la evidencia como respaldo si la
 * respuesta no trae `semaphore_counts`.
 */
export function saludFinanciera(diagnostico: CompanyDiagnostic | null): HealthHeroProps {
  const conteo: ConteoSemaforo = { VERDE: 0, AMARILLO: 0, ROJO: 0, NO_DISPONIBLE: 0, NO_INTERPRETABLE: 0 }
  const delBackend = diagnostico?.semaphore_counts
  if (delBackend) {
    conteo.VERDE = delBackend.verde
    conteo.AMARILLO = delBackend.amarillo
    conteo.ROJO = delBackend.rojo
    conteo.NO_DISPONIBLE = delBackend.no_disponible
    conteo.NO_INTERPRETABLE = delBackend.no_interpretable
  } else {
    for (const celda of celdasSemaforo(diagnostico)) conteo[celda.semaforo] += 1
  }

  const puntaje = aNumero(diagnostico?.score)
  const estado: HealthHeroProps['estado'] = !diagnostico || diagnostico.status === 'NO_FINANCIAL_DATA'
    ? 'SIN_DATOS'
    : diagnostico.status === 'CALCULADO' && puntaje !== null
      ? 'CALCULADO'
      : 'REGLAS_NO_VALIDADA'
  const calculado = estado === 'CALCULADO'

  return {
    estado,
    puntaje: calculado ? puntaje : null,
    etiqueta: calculado && diagnostico?.score_label && (ETIQUETAS_PUNTAJE as readonly string[]).includes(diagnostico.score_label)
      ? diagnostico.score_label
      : undefined,
    factores: calculado
      ? (diagnostico?.factors ?? []).flatMap((f) => {
          const factor = aFactor(f.factor)
          return factor ? [{ factor, puntaje: aNumero(f.score) }] : []
        })
      : [],
    conteo,
    periodo: diagnostico?.financial_record?.periodo,
  }
}

export type ObligacionVista = {
  id: string
  nombre: string
  periodo: string
  vence: string
  dias: number
  estado: EstadoObligacion
  monto: number | null
}

export function obligacionesDashboard(dashboard: CompanyDashboard, hoy: Date): ObligacionVista[] {
  return dashboard.obligations.items
    .map((item) => ({
      id: item.id,
      nombre: item.name,
      periodo: formatFechaMes(item.period),
      vence: formatFecha(item.due_date),
      dias: diasHasta(item.due_date, hoy),
      estado: (item.status === 'VENCIDA' || item.status === 'PROXIMA' ? item.status : 'PENDIENTE') as EstadoObligacion,
      monto: aNumero(item.estimated_amount),
    }))
    .sort((a, b) => a.dias - b.dias)
}
