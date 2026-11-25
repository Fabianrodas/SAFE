import { ChevronDown } from 'lucide-react'
import type { CompanyDiagnostic } from '@/api/public'
import { aSemaforo, formatValor, SemaforoBadge } from '@/portal/viz'
import { aNumero, aUnidad } from './modelo'

/**
 * Evidencia completa del diagnóstico, plegada por defecto (H14): está disponible
 * para quien la busca, pero ya no empuja los KPIs fuera de la primera pantalla.
 */
export function EvidenciaDiagnostico({ diagnostico }: { diagnostico: CompanyDiagnostic }) {
  if (diagnostico.evidence.length === 0) return null
  return (
    <details className="group rounded-xl border border-line bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[14px] font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
        <span>
          Ver los {diagnostico.evidence.length} indicadores evaluados
          <span className="ml-2 font-normal text-ink-500">
            {diagnostico.coverage.available_indicators} de {diagnostico.coverage.total_indicators} con valor guardado
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-ink-500 transition-transform duration-[var(--dur-base)] ease-[var(--ease-out-strong)] group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul aria-label="Evidencia financiera" className="divide-y divide-line/70 border-t border-line/70">
        {diagnostico.evidence.map((item) => (
          <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-5 py-2.5">
            <span className="flex min-w-0 items-baseline gap-2 text-[14px] text-ink-900">
              <span className="font-mono text-[12px] text-ink-500">{item.codigo}</span>
              <span>{item.nombre}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="num text-[14px] font-semibold text-ink-900">{formatValor(aNumero(item.valor), aUnidad(item.unidad))}</span>
              <SemaforoBadge semaforo={aSemaforo(item.valor === null ? null : item.semaforo)} />
            </span>
            <span className="col-span-2 text-[12px] text-ink-500">Fórmula v{item.formula_version}: {item.formula}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}
