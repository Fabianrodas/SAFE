import type { FactorIndicador, IndicadorCalculado, RegistroFinanciero, SaludFinanciera, SemaforoIndicador } from '@/portal/types'
import { calcularIndicadores } from '@/portal/financiero/calculo'

/*
 * Puente temporal: el puntaje de salud ahora lo calcula el backend (origin/main). Esta copia
 * mantiene viva la versión local de IndicadoresScreen hasta decidir con qué vista nos quedamos.
 */
const PESO_FACTOR: Record<FactorIndicador, number> = {
  LIQUIDEZ: 0.25,
  SOLVENCIA: 0.25,
  GESTION: 0.2,
  RENTABILIDAD: 0.3,
}

function puntajeSemaforo(semaforo: SemaforoIndicador): number {
  switch (semaforo) {
    case 'VERDE':
      return 100
    case 'AMARILLO':
      return 55
    case 'ROJO':
      return 15
    case 'NO_DISPONIBLE':
      return 0
  }
}

export function calcularSaludDesdeIndicadores(
  indicadores: Pick<IndicadorCalculado, 'factor' | 'semaforo'>[],
): SaludFinanciera {
  const factores = (Object.keys(PESO_FACTOR) as FactorIndicador[]).map((factor) => {
    const delFactor = indicadores.filter((i) => i.factor === factor)
    const puntaje = delFactor.length === 0
      ? 0
      : delFactor.reduce((suma, i) => suma + puntajeSemaforo(i.semaforo), 0) / delFactor.length
    return { factor, puntaje, peso: PESO_FACTOR[factor] }
  })
  const puntaje = factores.reduce((suma, f) => suma + f.puntaje * f.peso, 0)
  const etiqueta: SaludFinanciera['etiqueta'] =
    puntaje >= 80 ? 'Saludable' : puntaje >= 60 ? 'Estable' : puntaje >= 40 ? 'En riesgo' : 'Crítico'
  return { puntaje, etiqueta, factores }
}

export function calcularSaludFinanciera(r: RegistroFinanciero): SaludFinanciera {
  return calcularSaludDesdeIndicadores(calcularIndicadores(r))
}
