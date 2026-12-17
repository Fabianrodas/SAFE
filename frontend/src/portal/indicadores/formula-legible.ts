import { CODIGO_POR_CAMPO, PASOS_CAMPOS } from '@/portal/financiero/wizard-steps'

/** Magnitudes que el servidor calcula a partir de los rubros cargados. */
const DERIVADAS: Record<string, string> = {
  ACTIVO_CORRIENTE: 'Activo corriente',
  ACTIVO_NO_CORRIENTE: 'Activo no corriente',
  ACTIVO_TOTAL: 'Activo total',
  PASIVO_CORRIENTE: 'Pasivo corriente',
  PASIVO_NO_CORRIENTE: 'Pasivo no corriente',
  PASIVO_TOTAL: 'Pasivo total',
  PATRIMONIO: 'Patrimonio',
  UTILIDAD_BRUTA: 'Utilidad bruta',
  UTILIDAD_OPERACIONAL: 'Utilidad operacional',
  UAII: 'Utilidad antes de intereses e impuestos',
  UAI: 'Utilidad antes de impuestos',
  UTILIDAD_NETA: 'Utilidad neta',
}

/** Mismos nombres que la persona ve al cargar sus estados financieros. */
const NOMBRES = new Map([
  ...Object.entries(DERIVADAS),
  ...Object.values(PASOS_CAMPOS).flat().map((campo) => [CODIGO_POR_CAMPO[campo.key], campo.label] as const),
])

const SIGNOS: Record<string, string> = { '*': '×', '/': '÷', '-': '−' }

function nombreDe(codigo: string): string {
  const conocido = NOMBRES.get(codigo)
  if (conocido) return conocido
  // Rubros nuevos del Admin que esta versión no conoce: al menos sin guion bajo ni mayúsculas.
  const texto = codigo.replace(/_+/g, ' ').trim().toLowerCase()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** "CUENTAS_COBRAR * 30 / INGRESOS_OPERACIONALES" → "Cuentas por cobrar × 30 ÷ Ingresos operacionales". */
export function formulaLegible(formula: string | null | undefined): string {
  return (formula ?? '')
    .replace(/\s*([*/+-])\s*/g, (_, signo: string) => ` ${SIGNOS[signo] ?? signo} `)
    .replace(/[A-Z][A-Z0-9_]*/g, nombreDe)
    .trim()
}
