/** Ayudas para métricas y gráficos de las vistas de estados financieros. */
export const AYUDA_FINANCIERO_VISTAS = {
  ingresos: 'Son las ventas de la actividad principal en el último periodo confirmado, sin incluir el IVA.',
  utilidad: 'Es lo que queda después de restar costos, gastos e impuestos a los ingresos del periodo.',
  capitalTrabajo: 'Compara los recursos disponibles a corto plazo con las deudas próximas; un valor positivo suele dar más margen para operar.',
  evolucion: 'Compara ingresos, costos y gastos, utilidad y margen entre periodos; el margen muestra cuánto queda por cada dólar vendido.',
  cascada: 'Desglosa cómo los ingresos se convierten en utilidad al sumar otros ingresos y restar costos, gastos e impuestos.',
  compararPeriodos: 'Las barras muestran cuánto subieron o bajaron los ingresos, costos y gastos entre los dos periodos; el color señala si el cambio favorece al negocio.',
  composicionBalance: 'Muestra cómo se reparten tus activos y de dónde provienen los recursos que los financian.',
  indicadoresCalculados: 'Resume razones calculadas a partir de los valores del periodo para revisar liquidez, solvencia, gestión y rentabilidad.',
} as const
