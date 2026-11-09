import type { CompanySimulation } from '@/api/public'
import { Card } from '@/portal/components/Card'
import { formatUSD } from '@/portal/financiero/formato'

function formatearValor(valor: string | number, tipo: string): string {
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return String(valor)
  if (tipo === 'MONEDA') return formatUSD(numero)
  if (tipo === 'PORCENTAJE') return `${numero.toFixed(1)}%`
  return new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 }).format(numero)
}

/** Resultado guardado en el servidor: valores, cómo se calcularon y entradas usadas. */
export function ResultadosSimulacion({
  simulacion,
  onVolver,
  textoVolver = 'Regresar al Simulador',
}: {
  simulacion: CompanySimulation
  onVolver: () => void
  textoVolver?: string
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {simulacion.results.map((r) => (
          <Card key={r.id} className="flex min-h-[130px] flex-col gap-2">
            <p className="text-[12.5px] font-semibold text-ink-500">{r.nombre}</p>
            <p className="num mt-auto text-[26px] font-bold leading-none">{formatearValor(r.value, r.tipo_resultado)}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card as="section" padding="lg">
          <h2 className="text-[16px] font-semibold">Cómo se calcula</h2>
          <ul className="mt-3 flex flex-col gap-2 pl-5 text-[12.5px] leading-relaxed text-ink-700">
            {simulacion.results.map((r) => (
              <li key={r.id} className="list-disc">
                <span className="font-semibold text-ink-900">{r.nombre}:</span> {r.explicacion}
              </li>
            ))}
          </ul>
        </Card>
        <Card as="section" padding="lg">
          <h2 className="text-[16px] font-semibold">Valores usados</h2>
          <dl className="mt-3 grid grid-cols-1 gap-2 text-[12.5px] sm:grid-cols-2">
            {simulacion.inputs.map((i) => (
              <div key={i.id}>
                <dt className="text-ink-500">{i.nombre}</dt>
                <dd className="font-semibold text-ink-900">
                  {formatearValor(i.value, i.tipo_dato)}
                  {i.tipo_dato === 'NUMERO' && i.unidad ? ` ${i.unidad}` : ''}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <p className="rounded-xl border border-line bg-surface p-4 text-[12.5px] leading-relaxed text-ink-700">
        {simulacion.disclaimer}
      </p>

      <div className="flex flex-wrap justify-end gap-2.5">
        <button type="button" onClick={onVolver} className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700">
          {textoVolver}
        </button>
        <button type="button" onClick={() => window.print()} className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white">
          Exportar PDF
        </button>
      </div>
    </section>
  )
}
