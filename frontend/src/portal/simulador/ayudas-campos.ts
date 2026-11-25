/** Explicaciones del modo guiado para los escenarios y sus resultados. */
export const AYUDA_SIMULADOR = {
  variables: {
    numeroContrataciones: 'Indica cuántas personas planeas incorporar durante el escenario.',
    salarioMensual: 'Es el sueldo mensual previsto para cada persona contratada, antes de beneficios y aportes.',
    mesesSimular: 'Define cuántos meses quieres incluir en la proyección.',
    costoReclutamiento: 'Incluye el gasto estimado para buscar y seleccionar a cada nueva persona.',
    otrosBeneficios: 'Suma otros beneficios mensuales que entregarás a cada persona, además del sueldo.',
    porcentajeFondosReserva: 'Indica qué parte del sueldo se considera para el fondo de reserva, según tu caso.',
    ingresoAdicionalEsperado: 'Es el ingreso extra que esperas obtener gracias a las nuevas contrataciones.',
    mesesProductividadPlena: 'Estima cuántos meses tardará cada nueva persona en alcanzar su ritmo normal de trabajo.',
    ingresosMensualesBase: 'Registra las ventas mensuales actuales de tu actividad principal, sin incluir el IVA.',
    incrementoPct: 'Es el aumento mensual de ventas que quieres probar en el escenario.',
    inversionInicial: 'Incluye el desembolso inicial necesario para impulsar el aumento de ventas.',
    gastoOperativoAdicional: 'Es el gasto mensual extra que necesitarás para sostener el aumento de ventas.',
    pctCostoVariable: 'Indica qué parte de tus ventas se destina a costos que aumentan cuando vendes más.',
    variableGenerica: 'Ingresa el valor que mejor represente el supuesto de tu empresa para este escenario.',
  } as Record<string, string>,
  resultados: {
    INGRESO_ADICIONAL: 'Estima cuánto ingreso extra podría generar el escenario durante el periodo elegido.',
    COSTO_TOTAL: 'Suma los costos y gastos adicionales previstos para llevar a cabo el escenario.',
    IMPACTO_NETO: 'Resta el costo total al ingreso adicional; un valor más alto indica un resultado económico mejor.',
  } as Record<string, string>,
  resultadoGenerico: 'Resume el efecto estimado de esta variable durante el escenario elegido.',
  balance: 'Compara el ingreso adicional con el costo total; un impacto neto positivo indica que el escenario dejaría un excedente.',
} as const
