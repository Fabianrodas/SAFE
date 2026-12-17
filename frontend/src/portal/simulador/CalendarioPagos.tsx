import { useState } from 'react'
import type { CompanySimulation } from '@/api/simulations'
import { capitalizar, ChartFrame, DataTable, formatMesCorto, formatMesLargo, formatValor } from '@/portal/viz'
import { AYUDA_SIMULADOR } from './ayudas-campos'

type Detalle = NonNullable<CompanySimulation['detalle_mensual']>
type Mes = Detalle['calendario'][number]

const dinero = (valor: number) => formatValor(valor, 'MONEDA', { centavos: true })

/** Pagos que no se repiten todos los meses y explican los picos. */
function extraordinarios(mes: Mes, decimosAcumulados: boolean): Mes['conceptos'] {
  const codigos = ['UTILIDADES', 'RECLUTAMIENTO', ...(decimosAcumulados ? ['DECIMO_TERCERO', 'DECIMO_CUARTO'] : [])]
  return mes.conceptos.filter((concepto) => codigos.includes(concepto.codigo))
}

/** El IESS cobra estos aportes juntos, en un solo comprobante mensual. */
const PLANILLA_IESS = ['APORTE_PERSONAL_DESCONTADO', 'APORTE_PERSONAL_ASUMIDO', 'APORTE_PATRONAL', 'IECE_SECAP']

/** Dinero que sale cada mes: cuándo se paga, no cuándo se genera. */
export function CalendarioPagos({ detalle }: { detalle: Detalle }) {
  const meses = detalle.calendario
  const maximo = Math.max(...meses.map((mes) => Number(mes.pago)))
  const masAlto = meses.findIndex((mes) => Number(mes.pago) === maximo)
  const [activo, setActivo] = useState<number | null>(null)
  const mes = meses[activo ?? masAlto]
  if (!mes) return null
  const planilla = mes.conceptos.filter((c) => PLANILLA_IESS.includes(c.codigo))
  const otrosPagos = mes.conceptos.filter((c) => !PLANILLA_IESS.includes(c.codigo))
  const totalPlanilla = planilla.reduce((suma, c) => suma + Number(c.valor), 0)
  const picos = meses.filter((m) => extraordinarios(m, detalle.decimos_acumulados).length > 0)
  const pendiente = Number(detalle.queda_por_pagar)
  const cadaCuanto = Math.ceil(meses.length / 12)

  return (
    <ChartFrame
      titulo="Dinero que necesitas cada mes"
      ayudaTema="Dinero que necesitas cada mes"
      ayudaTexto={AYUDA_SIMULADOR.calendario}
      descripcion="Pagos de todas las contrataciones en el mes en que salen de tu cuenta."
      alto={220}
      resumen={`El mes más alto es ${formatMesLargo(meses[masAlto].periodo)}, con ${dinero(maximo)}.`}
      leyenda={[
        { id: 'pagos', nombre: 'Pagos del mes', color: 'series-1' },
        ...(picos.length ? [{ id: 'adicionales', nombre: 'Mes con pagos adicionales', color: 'series-2' as const }] : []),
      ]}
      tabla={
        <DataTable
          caption="Pagos por mes"
          filas={meses}
          claveFila={(m) => String(m.mes)}
          columnas={[
            { id: 'mes', titulo: 'Mes', render: (m) => `${m.mes}. ${capitalizar(formatMesLargo(m.periodo))}` },
            { id: 'detalle', titulo: 'Qué se paga', render: (m) => m.conceptos.map((c) => `${c.nombre}: ${dinero(Number(c.valor))}`).join(' · ') },
            { id: 'pago', titulo: 'Total', alinear: 'fin', render: (m) => <span className="num font-semibold">{dinero(Number(m.pago))}</span> },
          ]}
        />
      }
    >
      {({ alto }) => (
        <div className="flex flex-col gap-4">
          <div onPointerLeave={() => setActivo(null)}>
            <div className="flex items-end gap-0.5 border-b border-chart-axis sm:gap-1" style={{ height: alto - 24 }}>
              {meses.map((m, i) => (
                <button
                  key={m.mes}
                  type="button"
                  tabIndex={-1}
                  aria-label={`${capitalizar(formatMesLargo(m.periodo))}: ${dinero(Number(m.pago))}`}
                  onPointerEnter={() => setActivo(i)}
                  onClick={() => setActivo(i)}
                  className="flex h-full min-w-0 flex-1 items-end"
                >
                  <span
                    className={`block w-full rounded-t-[3px] transition-opacity duration-[var(--dur-fast)] ${picos.includes(m) ? 'bg-series-2' : 'bg-series-1'} ${activo !== null && activo !== i ? 'opacity-45' : ''}`}
                    style={{ height: `${maximo > 0 ? (Number(m.pago) / maximo) * 100 : 0}%` }}
                  />
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex gap-0.5 sm:gap-1" aria-hidden="true">
              {meses.map((m, i) => (
                <span key={m.mes} className="min-w-0 flex-1 text-center text-[10.5px] text-ink-500">
                  {i % cadaCuanto === 0 && <span className="inline-block whitespace-nowrap">{formatMesCorto(m.periodo)}</span>}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
            <div className="rounded-lg bg-surface p-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[13px] font-semibold text-ink-900">
                  {capitalizar(formatMesLargo(mes.periodo))}
                  {activo === null && <span className="font-medium text-ink-500"> · Mes más alto</span>}
                </p>
                <p className="num text-[18px] font-bold text-ink-900">{dinero(Number(mes.pago))}</p>
              </div>
              <ul className="mt-2 grid grid-cols-1 gap-x-5 gap-y-1 text-[12.5px] text-ink-700 sm:grid-cols-2">
                {otrosPagos.map((c) => (
                  <li key={c.codigo} className="flex justify-between gap-2">
                    <span>{c.nombre}</span>
                    <span className="num">{dinero(Number(c.valor))}</span>
                  </li>
                ))}
              </ul>
              {planilla.length > 0 && (
                <div className="mt-2.5 border-t border-line pt-2.5 text-[12.5px] text-ink-700">
                  <p className="flex justify-between gap-2 font-semibold text-ink-900">
                    <span>Planilla del IESS (un solo pago)</span>
                    <span className="num">{dinero(totalPlanilla)}</span>
                  </p>
                  <ul aria-label="Planilla del IESS" className="mt-1 grid grid-cols-1 gap-x-5 gap-y-1 sm:grid-cols-2">
                    {planilla.map((c) => (
                      <li key={c.codigo} className="flex justify-between gap-2">
                        <span>{c.nombre}</span>
                        <span className="num">{dinero(Number(c.valor))}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="rounded-lg bg-surface p-3.5">
              <p className="text-[12.5px] text-ink-700">Queda por pagar al final</p>
              <p className="num mt-1 text-[18px] font-bold text-ink-900">{dinero(pendiente)}</p>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">Ya se generó, pero se paga después del periodo: IESS del último mes, décimos acumulados o utilidades.</p>
            </div>
          </div>

          {picos.length > 0 && (
            <div>
              <h3 className="text-[13px] font-semibold text-ink-900">Meses con pagos adicionales</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {picos.map((m) => (
                  <li key={m.mes} className="rounded-lg border border-line px-3 py-2 text-[12px] text-ink-700">
                    <span className="font-semibold text-ink-900">{capitalizar(formatMesLargo(m.periodo))}</span>
                    {extraordinarios(m, detalle.decimos_acumulados).map((c) => (
                      <span key={c.codigo} className="block">{c.nombre}: <span className="num">{dinero(Number(c.valor))}</span></span>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {detalle.decimos_acumulados && (
            <p role="note" className="text-xs leading-relaxed text-ink-600">
              {detalle.region_estimada
                ? 'Tu empresa no tiene una provincia registrada: usamos el calendario de Sierra y Amazonía (décimo cuarto en agosto). En Costa e Insular se paga en marzo.'
                : detalle.region === 'COSTA'
                  ? 'Según la provincia de tu empresa, el décimo cuarto se paga hasta el 15 de marzo (Costa e Insular).'
                  : 'Según la provincia de tu empresa, el décimo cuarto se paga hasta el 15 de agosto (Sierra y Amazonía).'}
            </p>
          )}
        </div>
      )}
    </ChartFrame>
  )
}
