/** Adaptadores entre las respuestas de indicadores y los props de `@/portal/viz` (Persona B). */
import type { CompanyDiagnostic, FinancialIndicatorSnapshot, PersistedFinancialIndicator } from '@/api/public'
import type { IndicadorCalculado } from '@/portal/types'
import { formatValor, type ConteoSemaforo, type Factor, type Semaforo, type UnidadValor, type Umbrales } from '@/portal/viz'
import { umbralesIndicador } from '@/portal/financiero/calculo'

export const FACTORES: Factor[] = ['LIQUIDEZ', 'SOLVENCIA', 'GESTION', 'RENTABILIDAD']

export const FACTOR_LABEL: Record<Factor, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}

/** Unidad del catálogo → unidad de formato. Un RATIO se lee como "3,11 veces". */
export function unidadViz(unidad: IndicadorCalculado['unidad'] | null | undefined): UnidadValor {
  if (unidad === 'PORCENTAJE') return 'PORCENTAJE'
  if (unidad === 'DIAS') return 'DIAS'
  if (unidad === 'VECES' || unidad === 'RATIO') return 'VECES'
  return 'NUMERO'
}

function numero(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined) return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

/** Umbrales del backend; sin fila guardada (Tour) se usan los del catálogo local. */
export function umbralesDe(codigo: string, fila?: Pick<PersistedFinancialIndicator, 'umbral_bueno' | 'umbral_regular' | 'mejor_si_mayor'>): Umbrales | null {
  if (fila) {
    const bueno = numero(fila.umbral_bueno)
    const regular = numero(fila.umbral_regular)
    if (bueno === null || regular === null || fila.mejor_si_mayor === null) return null
    return { bueno, regular, mejorSiMayor: fila.mejor_si_mayor }
  }
  return umbralesIndicador(codigo)
}

export function conteoVacio(): ConteoSemaforo {
  return { VERDE: 0, AMARILLO: 0, ROJO: 0, NO_DISPONIBLE: 0, NO_INTERPRETABLE: 0 }
}

export function semaforoDe(
  valor: string | null,
  semaforo: string | null,
  estadoCalculo?: PersistedFinancialIndicator['estado_calculo'],
): Semaforo {
  if (estadoCalculo === 'NO_INTERPRETABLE' || semaforo === 'NO_INTERPRETABLE') return 'NO_INTERPRETABLE'
  return valor === null || semaforo === null || !['VERDE', 'AMARILLO', 'ROJO'].includes(semaforo)
    ? 'NO_DISPONIBLE'
    : (semaforo as Semaforo)
}

/** Builds a view model from the immutable result, including indicators unknown to the frontend catalog. */
export function indicadorDesdeSnapshot(row: FinancialIndicatorSnapshot): IndicadorCalculado {
  const valor = numero(row.valor)
  return {
    codigo: row.codigo,
    factor: row.factor,
    nombre: row.nombre,
    unidad: row.unidad,
    valor,
    valorFormateado: valor === null
      ? row.estado_calculo === 'NO_INTERPRETABLE' ? 'No interpretable' : 'Sin dato'
      : formatValor(valor, unidadViz(row.unidad)),
    semaforo: semaforoDe(row.valor, row.semaforo, row.estado_calculo),
    mejorSiMayor: row.mejor_si_mayor ?? false,
  }
}

/** A value trend is meaningful only when both saved results used the same definition. */
export function mismaDefinicionIndicador(a: FinancialIndicatorSnapshot, b: FinancialIndicatorSnapshot): boolean {
  if (!a.metadata_snapshot_completa || !b.metadata_snapshot_completa) return false
  const magnitudes = (rows: FinancialIndicatorSnapshot['magnitudes']) =>
    [...rows].sort((left, right) => left.codigo.localeCompare(right.codigo))
  return a.formula === b.formula
    && a.unidad === b.unidad
    && JSON.stringify(magnitudes(a.magnitudes)) === JSON.stringify(magnitudes(b.magnitudes))
}

/** Barras por factor a partir de `/diagnostic`: conteo por color y puntaje si está CALCULADO. */
export function factoresDesdeDiagnostico(diagnostico: CompanyDiagnostic) {
  const puntajes = new Map(diagnostico.factors.map((f) => [f.factor, Number(f.score)]))
  return FACTORES.map((factor) => {
    const conteo = conteoVacio()
    for (const item of diagnostico.evidence) {
      if (item.factor === factor) {
        conteo[semaforoDe(item.valor, item.semaforo, item.estado_calculo)] += 1
      }
    }
    return { factor, puntaje: puntajes.get(factor) ?? null, conteo }
  })
}

export function numeroDe(valor: string | null | undefined): number | null {
  return numero(valor)
}
