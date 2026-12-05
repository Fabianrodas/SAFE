import type { SimulationScenarioDetail, SimulationScenarioSummary } from '@/api/public'

export const ESCENARIOS_SIMULADOR_TOUR: SimulationScenarioSummary[] = [
  {
    id: 'tour-escenario-ventas',
    codigo: 'AUMENTO_VENTAS',
    nombre: 'Aumento de ventas',
    categoria: 'FINANCIERO',
    descripcion: 'Revisa cómo crecerían tus ingresos y tu utilidad si aumentan las ventas.',
    estado_publicacion: 'PUBLICADO',
  },
]

export const DETALLE_ESCENARIO_VENTAS_TOUR: SimulationScenarioDetail = {
  ...ESCENARIOS_SIMULADOR_TOUR[0]!,
  parametros_sistema: [],
  variables: [
    {
      id: 'tour-variable-ingresos',
      codigo: 'ingresosMensualesBase',
      nombre: 'Ingresos mensuales actuales',
      descripcion: 'Promedio de ventas mensuales usado como punto de partida.',
      tipo_dato: 'MONEDA',
      unidad: 'USD',
      valor_minimo: '0',
      valor_maximo: null,
      obligatoria: true,
      orden_visualizacion: 1,
    },
    {
      id: 'tour-variable-incremento',
      codigo: 'incrementoPct',
      nombre: '% de incremento mensual de ventas',
      descripcion: 'Porcentaje de crecimiento supuesto para el escenario.',
      tipo_dato: 'PORCENTAJE',
      unidad: '%',
      valor_minimo: '0',
      valor_maximo: '50',
      obligatoria: true,
      orden_visualizacion: 2,
    },
    {
      id: 'tour-variable-costo',
      codigo: 'pctCostoVariable',
      nombre: '% de costo variable',
      descripcion: 'Proporción de los ingresos que se destina a producir o vender.',
      tipo_dato: 'PORCENTAJE',
      unidad: '%',
      valor_minimo: '0',
      valor_maximo: '100',
      obligatoria: true,
      orden_visualizacion: 3,
    },
  ],
  resultados: [],
}

export const VALORES_ESCENARIO_VENTAS_TOUR: Record<string, string> = {
  ingresosMensualesBase: '48200',
  incrementoPct: '5',
  pctCostoVariable: '57.3',
}
