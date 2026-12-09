import {
  getCompanyDiagnostic,
  getCompanyFinancialIndicatorHistory,
  getCompanyFinancialIndicators,
  getMyFinancialRecords,
} from '@/api/public'
import { registroDesdeBorrador } from '@/portal/financiero/wizard-steps'

export function cargarRegistrosIndicadores() {
  return getMyFinancialRecords().then((rows) => rows.map(registroDesdeBorrador))
}

export function cargarHistorialIndicadores(empresaId: string) {
  return getCompanyFinancialIndicatorHistory(empresaId)
}

export function cargarIndicadores(empresaId: string, registroId: string) {
  return getCompanyFinancialIndicators(empresaId, registroId)
}

export function cargarDiagnostico(empresaId: string) {
  return getCompanyDiagnostic(empresaId)
}
