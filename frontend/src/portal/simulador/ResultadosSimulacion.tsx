import type { CompanySimulation } from '@/api/public'
import { Card } from '@/portal/components/Card'
import { KpiTile, formatValor, type UnidadValor } from '@/portal/viz'
import { ResultadosBarras } from './ResultadosBarras'
import { AYUDA_SIMULADOR } from './ayudas-campos'

function unidadResultado(tipo: string): UnidadValor {
  if (tipo === 'MONEDA') return 'MONEDA'
  if (tipo === 'PORCENTAJE') return 'PORCENTAJE'
  return 'NUMERO'
}

/** Valor de un resultado o entrada; los porcentajes del simulador llegan en puntos (12 = 12 %). */
function valorResultado(valor: string | number, tipo: string): number | null {
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return null
  return tipo === 'PORCENTAJE' ? numero / 100 : numero
}

/** Resultado guardado en el servidor: balance del escenario, cada resultado con su explicación y las entradas usadas. */
export function ResultadosSimulacion({
  simulacion,
  onVolver,
  textoVolver = 'Regresar al Simulador',
}: {
  simulacion: CompanySimulation
  onVolver: () => void
  textoVolver?: string
}) {
  const meses = Number(simulacion.inputs.find((i) => i.codigo === 'mesesSimular')?.value)

  return (
    <section className="flex flex-col gap-4">
      <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {simulacion.results.map((r) => (
          <li key={r.id} className="flex flex-col gap-2">
            <KpiTile
              titulo={r.nombre}
              ayudaTema={r.nombre}
              ayudaTexto={AYUDA_SIMULADOR.resultados[r.codigo] || AYUDA_SIMULADOR.resultadoGenerico}
              valor={valorResultado(r.value, r.tipo_resultado)}
              unidad={unidadResultado(r.tipo_resultado)}
              subtitulo={[meses > 0 ? `En ${meses} meses` : null, r.explicacion].filter(Boolean).join(' · ')}
            />
          </li>
        ))}
      </ul>

      <ResultadosBarras simulacion={simulacion} />

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold">Valores usados</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          {simulacion.inputs.map((i) => (
            <div key={i.id}>
              <dt className="text-ink-500">{i.nombre}</dt>
              <dd className="num font-semibold text-ink-900">
                {formatValor(valorResultado(i.value, i.tipo_dato), unidadResultado(i.tipo_dato))}
                {i.tipo_dato === 'NUMERO' && i.unidad ? ` ${i.unidad}` : ''}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <p className="rounded-xl border border-line bg-surface p-4 text-[13px] leading-relaxed text-ink-700">
        {simulacion.disclaimer}
      </p>

      <div className="flex flex-wrap justify-end gap-2.5">
        <button type="button" onClick={onVolver} className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700 transition-transform duration-[var(--dur-fast)] active:scale-[0.97]">
          {textoVolver}
        </button>
        <button type="button" onClick={() => window.print()} className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white transition-transform duration-[var(--dur-fast)] active:scale-[0.97]">
          Exportar PDF
        </button>
      </div>
    </section>
  )
}
