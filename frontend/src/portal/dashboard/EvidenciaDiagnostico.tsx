import type { CompanyDiagnostic } from '@/api/public'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { aSemaforo, DataTable, formatValor, SemaforoBadge, type DataTableColumna } from '@/portal/viz'
import { formulaLegible } from '@/portal/indicadores/formula-legible'
import { aNumero, aUnidad } from './modelo'
import { AYUDA_DASHBOARD } from './ayudas-campos'

type Fila = CompanyDiagnostic['evidence'][number]

const FACTOR: Record<string, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}
const RANGO: Record<string, number> = { ROJO: 0, AMARILLO: 1, VERDE: 2 }

const COLUMNAS: DataTableColumna<Fila>[] = [
  {
    id: 'indicador',
    titulo: 'Indicador',
    valorOrden: (f) => f.nombre,
    render: (f) => (
      <span className="block min-w-[200px]">
        <span className="block font-medium text-ink-900">{f.nombre}</span>
        <span className="text-[12px] text-ink-500">{formulaLegible(f.formula)}</span>
      </span>
    ),
  },
  { id: 'factor', titulo: 'Factor', valorOrden: (f) => f.factor, render: (f) => <span className="text-ink-700">{FACTOR[f.factor] ?? f.factor}</span> },
  {
    id: 'valor',
    titulo: 'Valor',
    alinear: 'fin',
    valorOrden: (f) => aNumero(f.valor),
    render: (f) => <span className="num whitespace-nowrap font-semibold text-ink-900">{formatValor(aNumero(f.valor), aUnidad(f.unidad))}</span>,
  },
  {
    id: 'estado',
    titulo: 'Estado',
    valorOrden: (f) => (f.valor === null ? 3 : RANGO[f.semaforo ?? ''] ?? 3),
    render: (f) => <SemaforoBadge semaforo={aSemaforo(f.valor === null ? null : f.semaforo)} />,
  },
]

/** Los indicadores evaluados del último periodo, siempre visibles y paginados de 5 en 5. */
export function EvidenciaDiagnostico({ diagnostico }: { diagnostico: CompanyDiagnostic }) {
  if (diagnostico.evidence.length === 0) return null
  return (
    <section aria-labelledby="evidencia-titulo" className="overflow-hidden rounded-xl border border-line bg-card">
      <header className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-3 pt-5">
        <div className="flex items-center gap-1.5">
          <h2 id="evidencia-titulo" className="text-[16px] font-semibold text-ink-900">Indicadores evaluados</h2>
          <AyudaInfo tema="Indicadores evaluados" texto={AYUDA_DASHBOARD.indicadoresEvaluados} />
        </div>
        <p className="text-[13px] text-ink-500">
          {diagnostico.coverage.available_indicators} de {diagnostico.coverage.total_indicators} con valor guardado
        </p>
      </header>
      <DataTable
        caption="Indicadores evaluados"
        columnas={COLUMNAS}
        filas={diagnostico.evidence}
        claveFila={(f) => f.id}
        ordenInicial={{ columna: 'estado', direccion: 'asc' }}
        porPagina={5}
      />
    </section>
  )
}
