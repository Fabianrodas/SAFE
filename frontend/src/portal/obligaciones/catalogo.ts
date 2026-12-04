import type { ObligacionCatalogo } from '@/portal/types'

export const OBLIGACIONES_CATALOGO: ObligacionCatalogo[] = [
  {
    codigo: 'IVA_MENSUAL',
    nombre: 'Declaración de IVA',
    categoria: 'TRIBUTARIA',
    institucion: 'SRI',
    periodicidad: 'MENSUAL',
    formulario: 'Formulario 104',
    usaNovenoDigito: true,
    permiteMontoEstimado: true,
  },
  {
    codigo: 'RET_FUENTE_MENSUAL',
    nombre: 'Retención en la fuente del Impuesto a la Renta',
    categoria: 'TRIBUTARIA',
    institucion: 'SRI',
    periodicidad: 'MENSUAL',
    formulario: 'Formulario 103',
    usaNovenoDigito: true,
    permiteMontoEstimado: true,
  },
  {
    codigo: 'IR_SOCIEDADES',
    nombre: 'Impuesto a la Renta — Sociedades',
    categoria: 'TRIBUTARIA',
    institucion: 'SRI',
    periodicidad: 'ANUAL',
    formulario: 'Formulario 101',
    usaNovenoDigito: true,
    permiteMontoEstimado: true,
  },
  {
    codigo: 'ANTICIPO_IR',
    nombre: 'Anticipo Impuesto a la Renta',
    categoria: 'TRIBUTARIA',
    institucion: 'SRI',
    periodicidad: 'EVENTUAL',
    formulario: 'Revisar según el caso con el SRI',
    usaNovenoDigito: false,
    permiteMontoEstimado: true,
  },
  {
    codigo: 'CUOTA_RIMPE',
    nombre: 'Impuesto a la Renta — Negocio Popular',
    categoria: 'TRIBUTARIA',
    institucion: 'SRI',
    periodicidad: 'ANUAL',
    formulario: 'Declaración de Renta RIMPE',
    usaNovenoDigito: true,
    permiteMontoEstimado: true,
  },
  {
    codigo: 'IR_RIMPE_EMPRENDEDOR',
    nombre: 'Impuesto a la Renta — RIMPE Emprendedor',
    categoria: 'TRIBUTARIA',
    institucion: 'SRI',
    periodicidad: 'ANUAL',
    formulario: 'Declaración de Renta RIMPE',
    usaNovenoDigito: true,
    permiteMontoEstimado: true,
  },
]

export function obligacionPorCodigo(codigo: string): ObligacionCatalogo | undefined {
  return OBLIGACIONES_CATALOGO.find((o) => o.codigo === codigo)
}
