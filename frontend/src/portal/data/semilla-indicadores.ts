/**
 * Datos del modo Tour para Indicadores (Persona B).
 * Mismo formato que `/diagnostic` para no inventar un camino aparte; sin puntaje,
 * porque mientras la metodología no esté validada no se muestra ningún número de salud.
 */
import type { CompanyDiagnostic } from '@/api/public'
import type { IndicadorCalculado } from '@/portal/types'

export function diagnosticoTour(companyId: string, periodo: string, indicadores: IndicadorCalculado[]): CompanyDiagnostic {
  const conteo = { verde: 0, amarillo: 0, rojo: 0, no_disponible: 0, no_interpretable: 0 }
  for (const i of indicadores) {
    if (i.semaforo === 'VERDE') conteo.verde += 1
    else if (i.semaforo === 'AMARILLO') conteo.amarillo += 1
    else if (i.semaforo === 'ROJO') conteo.rojo += 1
    else if (i.semaforo === 'NO_INTERPRETABLE') conteo.no_interpretable += 1
    else conteo.no_disponible += 1
  }
  const disponibles = indicadores.length - conteo.no_disponible - conteo.no_interpretable
  return {
    company_id: companyId,
    status: 'REGLAS_NO_VALIDADA',
    financial_record: { id: `tour-${periodo}`, periodo, version: 1 },
    score: null,
    score_label: null,
    factors: [],
    semaphore_counts: conteo,
    methodology: { version: 1, validated: false, approved_at: null },
    coverage: {
      available_indicators: disponibles,
      total_indicators: indicadores.length,
      percentage: indicadores.length ? ((disponibles * 100) / indicadores.length).toFixed(2) : null,
    },
    strengths: indicadores.filter((i) => i.semaforo === 'VERDE').map((i) => i.codigo),
    risks: indicadores.filter((i) => i.semaforo === 'ROJO').map((i) => i.codigo),
    recommendations: [],
    professional_review_required: null,
    professional_review_status: 'NOT_CONFIGURED',
    evidence: indicadores.map((i) => ({
      id: `tour-${i.codigo}`,
      codigo: i.codigo,
      factor: i.factor,
      nombre: i.nombre,
      unidad: i.unidad,
      valor: i.valor === null ? null : String(i.valor),
      semaforo: i.semaforo,
      estado_calculo: i.semaforo === 'NO_INTERPRETABLE'
        ? 'NO_INTERPRETABLE'
        : i.valor === null ? 'SIN_DATO' : 'CALCULADO',
      formula_version: '1.0',
      formula: '',
    })),
    disclaimer: 'Datos de demostración. No sustituye asesoría profesional.',
  }
}
