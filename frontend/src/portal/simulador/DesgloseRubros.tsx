import type { CompanySimulation } from '@/api/simulations'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { Card } from '@/portal/components/Card'
import { formatMesLargo, formatValor } from '@/portal/viz'
import { AYUDA_SIMULADOR } from './ayudas-campos'

type Detalle = NonNullable<CompanySimulation['detalle_mensual']>

const dinero = (valor: string) => formatValor(Number(valor), 'MONEDA', { centavos: true })

/** Costo generado por rubro y año simulado: aquí se ve el salto de los fondos de reserva. */
export function DesgloseRubros({ detalle }: { detalle: Detalle }) {
  const anios = detalle.total_por_anio.length
  const meses = detalle.calendario.length
  const total = Number(detalle.total) || 1
  const inicioFondos = detalle.calendario[detalle.mes_inicio_fondos - 1]
  return (
    <Card as="section" padding="lg" aria-labelledby="desglose-rubros">
      <div className="flex items-center gap-1.5">
        <h2 id="desglose-rubros" className="text-lg font-semibold">Desglose por rubros</h2>
        <AyudaInfo tema="Desglose por rubros" texto={AYUDA_SIMULADOR.desglose} />
      </div>
      <p className="mt-1 text-[13px] text-ink-700">Costo de todas las contrataciones, según el año en que se genera.</p>
      <div className="mt-4 overflow-x-auto">
        <table className={`w-full border-collapse text-[11.5px] sm:text-[13.5px] ${anios > 2 ? 'min-w-[440px]' : ''}`}>
          <caption className="sr-only">Costo por rubro y año simulado</caption>
          <thead>
            <tr className="border-b border-line bg-surface/60 text-[11px] uppercase tracking-wide text-ink-500">
              <th scope="col" className="px-1 py-2.5 sm:px-3 text-left font-semibold">Rubro</th>
              {anios > 1 && detalle.total_por_anio.map((_, i) => (
                <th key={i} scope="col" className="px-1 py-2.5 sm:px-3 text-right font-semibold">
                  Año {i + 1}
                  {meses < (i + 1) * 12 && <span className="block normal-case tracking-normal">{meses - i * 12} {meses - i * 12 === 1 ? 'mes' : 'meses'}</span>}
                </th>
              ))}
              <th scope="col" className="px-1 py-2.5 sm:px-3 text-right font-semibold">Total</th>
              <th scope="col" className="hidden px-1 py-2.5 sm:px-3 text-right font-semibold sm:table-cell">% del costo</th>
            </tr>
          </thead>
          <tbody>
            {detalle.rubros.map((rubro) => (
              <tr key={rubro.codigo} className="border-b border-line/60">
                <th scope="row" className="px-1 py-2.5 sm:px-3 text-left font-medium text-ink-900">
                  <span>
                    {rubro.nombre}{' '}
                    {AYUDA_SIMULADOR.rubros[rubro.codigo] && <AyudaInfo tema={rubro.nombre} texto={AYUDA_SIMULADOR.rubros[rubro.codigo]} className="align-middle" />}
                  </span>
                </th>
                {anios > 1 && rubro.por_anio.map((valor, i) => (
                  <td key={i} className="num px-1 py-2.5 sm:px-3 text-right text-ink-700">{dinero(valor)}</td>
                ))}
                <td className="num px-1 py-2.5 sm:px-3 text-right font-semibold text-ink-900">{dinero(rubro.total)}</td>
                <td className="num hidden px-1 py-2.5 sm:px-3 text-right text-ink-500 sm:table-cell">{formatValor(Number(rubro.total) / total, 'PORCENTAJE')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-surface/60 font-bold text-ink-900">
              <th scope="row" className="px-1 py-3 sm:px-3 text-left">Costo total</th>
              {anios > 1 && detalle.total_por_anio.map((valor, i) => (
                <td key={i} className="num px-1 py-3 sm:px-3 text-right">{dinero(valor)}</td>
              ))}
              <td className="num px-1 py-3 sm:px-3 text-right">{dinero(detalle.total)}</td>
              <td className="num hidden px-1 py-3 sm:px-3 text-right sm:table-cell">{formatValor(1, 'PORCENTAJE')}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p role="note" className="mt-3 rounded-lg bg-surface px-3 py-2 text-xs leading-relaxed text-ink-600">
        {inicioFondos
          ? detalle.mes_inicio_fondos === 1
            ? 'Los fondos de reserva se pagan desde el primer mes porque ya cumplieron un año de trabajo en tu empresa.'
            : `Los fondos de reserva empiezan en el mes ${detalle.mes_inicio_fondos} (${formatMesLargo(inicioFondos.periodo)}), al iniciar el segundo año de trabajo.`
          : `Los fondos de reserva empiezan al iniciar el segundo año de trabajo. En este periodo no se pagan; si la contratación continúa, se sumarán desde el mes ${detalle.mes_inicio_fondos}.`}
      </p>
    </Card>
  )
}

/** Lo que llega al bolsillo de cada persona, antes y después de los fondos de reserva. */
export function PagoColaborador({ detalle }: { detalle: Detalle }) {
  const c = detalle.colaborador
  const filas = [
    { nombre: 'Sueldo', valor: dinero(c.sueldo) },
    {
      nombre: 'Aporte personal al IESS',
      valor: detalle.aporte_asumido ? 'Lo paga la empresa' : dinero(String(-Number(c.descuento_iess))),
    },
    {
      nombre: 'Décimos',
      valor: detalle.decimos_acumulados ? 'Acumulados' : `+${dinero(c.decimos_mensuales)}`,
    },
  ]
  const cambia = detalle.mes_inicio_fondos > 1
  return (
    <Card as="section" padding="lg" aria-labelledby="pago-colaborador">
      <div className="flex items-center gap-1.5">
        <h2 id="pago-colaborador" className="text-lg font-semibold">Lo que recibe cada colaborador al mes</h2>
        <AyudaInfo tema="Lo que recibe el colaborador" texto={AYUDA_SIMULADOR.colaborador} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <dl className="flex flex-col gap-2 text-[13.5px]">
          {filas.map((fila) => (
            <div key={fila.nombre} className="flex justify-between gap-3 border-b border-line/60 pb-2 last:border-0">
              <dt className="text-ink-700">{fila.nombre}</dt>
              <dd className="num text-right font-semibold text-ink-900">{fila.valor}</dd>
            </div>
          ))}
        </dl>
        <div className={`grid gap-3 ${cambia ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {cambia && (
            <div className="rounded-lg bg-surface p-3.5">
              <p className="text-[12.5px] text-ink-700">Al inicio</p>
              <p className="num mt-1 text-[22px] font-bold leading-none text-ink-900">{dinero(c.recibe_al_inicio)}</p>
            </div>
          )}
          <div className="rounded-lg bg-surface p-3.5">
            <p className="text-[12.5px] text-ink-700">{cambia ? `Desde el mes ${detalle.mes_inicio_fondos}` : 'Desde el primer mes'}</p>
            <p className="num mt-1 text-[22px] font-bold leading-none text-ink-900">{dinero(c.recibe_con_fondos)}</p>
            <p className="mt-1.5 text-[11.5px] text-ink-500">Incluye fondos de reserva, si no los acumula en el IESS.</p>
          </div>
        </div>
      </div>
    </Card>
  )
}
