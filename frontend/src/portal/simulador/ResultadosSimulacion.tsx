import { useEffect, useState } from 'react'
import { CalendarRange, Download, Info, TrendingDown, TrendingUp } from 'lucide-react'
import type { CompanySimulation } from '@/api/simulations'
import { Card } from '@/portal/components/Card'
import { formatUSD } from '@/portal/financiero/formato'
import { formatMesLargo } from '@/portal/viz/format'
import { cn } from '@/lib/utils'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SIMULADOR } from './ayudas-campos'
import { CalendarioPagos } from './CalendarioPagos'
import { DesgloseRubros, PagoColaborador } from './DesgloseRubros'
import { etiquetaGuardada } from './opciones'
import { ResultadosBarras } from './ResultadosBarras'

type Resultado = CompanySimulation['results'][number]

function formatearValor(valor: string | number, tipo: string): string {
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return String(valor)
  if (tipo === 'MONEDA') return formatUSD(numero)
  if (tipo === 'PORCENTAJE') return `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(numero)}%`
  return new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 }).format(numero)
}

/** El resultado que resume la decisión: el impacto neto si existe, si no el último en orden. */
function elegirPrincipal(results: Resultado[]): Resultado | undefined {
  return results.find((r) => r.codigo === 'IMPACTO_NETO') ?? results[results.length - 1]
}

/** Parte del ingreso que se lleva el costo, solo si ambos existen y el ingreso es positivo. */
export function proporcionCosto(results: Resultado[]): { ingreso: Resultado; costo: Resultado; pct: number } | null {
  const ingreso = results.find((r) => r.codigo === 'INGRESO_ADICIONAL')
  const costo = results.find((r) => r.codigo === 'COSTO_TOTAL')
  if (!ingreso || !costo) return null
  const i = Number(ingreso.value)
  const c = Number(costo.value)
  if (!Number.isFinite(i) || !Number.isFinite(c) || i <= 0 || c < 0 || c > i) return null
  return { ingreso, costo, pct: (c / i) * 100 }
}

/** Meses que cubre la simulación, si el escenario los pide como entrada. */
function mesesSimulados(inputs: CompanySimulation['inputs']): number | null {
  const entrada =
    inputs.find((i) => i.codigo === 'mesesSimular') ??
    inputs.find((i) => i.unidad === 'meses' && /simular/i.test(i.nombre))
  const meses = Number(entrada?.value)
  return Number.isFinite(meses) && meses > 0 ? meses : null
}

/**
 * Cuenta desde 0 hasta el valor final una sola vez, al mostrar el resultado.
 * Sin animación si el usuario pidió reducir movimiento o el entorno no lo soporta.
 */
function useConteo(objetivo: number, duracionMs = 700): number {
  const animar =
    Number.isFinite(objetivo) &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [valor, setValor] = useState(animar ? 0 : objetivo)

  useEffect(() => {
    if (!animar) return
    let frame = 0
    const inicio = performance.now()
    const paso = (ahora: number) => {
      const t = Math.min(1, (ahora - inicio) / duracionMs)
      const suavizado = 1 - Math.pow(1 - t, 3)
      setValor(t === 1 ? objetivo : objetivo * suavizado)
      if (t < 1) frame = requestAnimationFrame(paso)
    }
    frame = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(frame)
  }, [animar, objetivo, duracionMs])

  return animar ? valor : objetivo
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
  const principal = elegirPrincipal(simulacion.results)
  const prioridad = (r: Resultado) => (r.codigo === 'INGRESO_ADICIONAL' ? 0 : r.codigo === 'COSTO_TOTAL' ? 1 : 2)
  const secundarios = simulacion.results
    .filter((r) => r.id !== principal?.id)
    .sort((a, b) => prioridad(a) - prioridad(b))
  const valorPrincipal = Number(principal?.value)
  const negativo = Number.isFinite(valorPrincipal) && valorPrincipal < 0
  const proporcion = proporcionCosto(simulacion.results)
  const Tendencia = negativo ? TrendingDown : TrendingUp
  const meses = mesesSimulados(simulacion.inputs)
  const detalle = simulacion.detalle_mensual
  const recuperacion = detalle?.calendario.find((m) => m.mes === detalle.mes_recuperacion)
  const valorAnimado = useConteo(valorPrincipal)

  // Lectura en palabras cuando no hay ingreso con qué comparar (p. ej. contratar personal).
  const ingreso = Number(simulacion.results.find((r) => r.codigo === 'INGRESO_ADICIONAL')?.value)
  const costo = Number(simulacion.results.find((r) => r.codigo === 'COSTO_TOTAL')?.value)
  const lectura = !Number.isFinite(valorPrincipal)
    ? null
    : Number.isFinite(costo) && (!Number.isFinite(ingreso) || ingreso <= 0)
      ? `No hay ingreso adicional proyectado: el costo del periodo (${formatUSD(costo)}) reduce la utilidad en esa misma cantidad.`
      : negativo
        ? `El costo del periodo supera al ingreso adicional en ${formatUSD(Math.abs(valorPrincipal))}.`
        : `El escenario deja ${formatUSD(valorPrincipal)} adicionales en la utilidad del periodo.`

  return (
    <section className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:items-stretch">
        {principal && (
          <Card
            as="article"
            aria-labelledby="resultado-principal"
            className={cn(
              'relative flex flex-col gap-4 overflow-hidden p-6',
              meses ? 'lg:col-span-3' : 'lg:col-span-5',
              negativo ? 'border-destructive/30' : 'border-emerald-brand/35',
            )}
          >
            <div
              aria-hidden
              className={cn(
                'pointer-events-none absolute inset-0 bg-linear-to-br to-transparent',
                negativo ? 'from-destructive/10' : 'from-emerald-brand/12',
              )}
            />
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <p id="resultado-principal" className="text-sm font-semibold uppercase tracking-wide text-ink-700">{principal.nombre}</p>
                <AyudaInfo tema={principal.nombre} texto={AYUDA_SIMULADOR.resultados[principal.codigo] || AYUDA_SIMULADOR.resultadoGenerico} />
              </div>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                  negativo
                    ? 'bg-destructive/12 text-destructive'
                    : 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand',
                )}
              >
                <Tendencia className="size-3.5" aria-hidden />
                {negativo ? 'Resultado negativo' : 'Resultado positivo'}
              </span>
            </div>

            <div className="relative flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p
                className={cn(
                  'num text-[44px] font-bold leading-none tracking-tight sm:text-[52px]',
                  negativo ? 'text-destructive' : 'text-emerald-deep dark:text-emerald-brand',
                )}
              >
                {formatearValor(valorAnimado, principal.tipo_resultado)}
              </p>
              {meses && (
                <span className="text-sm text-ink-700">
                  en {meses} {meses === 1 ? 'mes' : 'meses'}
                </span>
              )}
            </div>

            {proporcion ? (
              <div className="relative mt-auto flex flex-col gap-2.5">
                <div
                  className="flex h-3 w-full overflow-hidden rounded-full bg-emerald-brand/70"
                  role="img"
                  aria-label={`El costo representa el ${proporcion.pct.toFixed(0)}% del ingreso adicional`}
                >
                  <div className="animate-safe-bar-grow h-full bg-amber-brand" style={{ width: `${proporcion.pct}%` }} />
                </div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-[13px] text-ink-700">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-amber-brand" aria-hidden />
                    Costo: {proporcion.pct.toFixed(0)}% del ingreso
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-emerald-brand" aria-hidden />
                    Te queda: {(100 - proporcion.pct).toFixed(0)}%
                  </span>
                </div>
              </div>
            ) : lectura ? (
              <p className="relative mt-auto rounded-lg bg-card/70 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink-700">
                {lectura}
              </p>
            ) : null}
          </Card>
        )}

        {meses && detalle ? (
          <Card className="flex flex-col justify-center gap-3 border-navy-600 bg-navy-600 p-6 text-white lg:col-span-2">
            <div className="flex items-center gap-2 text-white/80">
              <CalendarRange className="size-4" aria-hidden />
              <p className="text-sm font-semibold">¿Cuándo se recupera?</p>
              <AyudaInfo tema="¿Cuándo se recupera?" texto={AYUDA_SIMULADOR.recuperacion} />
            </div>
            <p className={cn('font-display font-bold leading-none tracking-tight', recuperacion ? 'text-[44px]' : 'text-[28px]')}>
              {recuperacion ? `Mes ${recuperacion.mes}` : 'No se recupera'}
            </p>
            <p className="text-[13px] text-white/75">
              {recuperacion
                ? `Desde ${formatMesLargo(recuperacion.periodo)}, el ingreso adicional cubre lo que cuesta contratar.`
                : `En los ${meses} meses simulados, el ingreso adicional no alcanza a cubrir el costo.`}
            </p>
          </Card>
        ) : meses && (
          <Card className={cn('relative flex flex-col justify-center gap-3 overflow-hidden border-navy-600 bg-navy-600 p-6 text-white', principal ? 'lg:col-span-2' : 'lg:col-span-5')}>
            <div className="flex items-center gap-2 text-white/80">
              <CalendarRange className="size-4" aria-hidden />
              <p className="text-sm font-semibold">Periodo simulado</p>
            </div>
            <p className="flex items-baseline gap-2 leading-none">
              <span className="num font-display text-[48px] font-bold tracking-tight">{meses}</span>{' '}
              <span className="text-xl font-semibold text-white/85">{meses === 1 ? 'mes' : 'meses'}</span>
            </p>
            <p className="text-[13px] text-white/75">Los montos con «total» acumulan este periodo; los valores mensuales se muestran por mes.</p>
          </Card>
        )}
      </div>

      {detalle && (
        <>
          <DesgloseRubros detalle={detalle} />
          <CalendarioPagos detalle={detalle} />
          <PagoColaborador detalle={detalle} />
        </>
      )}

      <ResultadosBarras simulacion={simulacion} />

      {simulacion.parametros_sistema.length > 0 ? (
        <Card as="section" padding="lg">
          <h2 className="text-lg font-semibold">Parámetros vigentes usados</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {simulacion.parametros_sistema.map((parametro) => (
              <li key={parametro.codigo} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-3 last:border-0 last:pb-0">
                <div>
                  <p className="text-sm font-semibold text-ink-900">{parametro.nombre}</p>
                  <p className="text-xs text-ink-500">
                    {parametro.codigo === 'MESES_FONDO_RESERVA'
                      ? 'Se aplica al cumplir 12 meses de trabajo en tu empresa.'
                      : parametro.codigo === 'FONDO_RESERVA_PCT'
                        ? 'Tasa legal usada para los meses que corresponden.'
                        : parametro.vigente_desde
                      ? `Vigente del ${parametro.vigente_desde}${parametro.vigente_hasta ? ` al ${parametro.vigente_hasta}` : ''}`
                      : 'Regla aplicada al escenario'}
                  </p>
                </div>
                <span className="num font-semibold text-ink-900">
                  {parametro.codigo === 'SBU_VIGENTE'
                    ? formatUSD(Number(parametro.valor))
                    : parametro.codigo === 'MESES_FONDO_RESERVA'
                      ? `${Number(parametro.valor)} meses`
                      : `${Number(parametro.valor).toFixed(2)}${parametro.unidad ?? ''}`}
                </span>
                <a href={parametro.fuente} target="_blank" rel="noreferrer" className="text-xs font-semibold text-navy-700 underline">
                  Ver fuente
                </a>
              </li>
            ))}
          </ul>
          {simulacion.codigo_escenario === 'CONTRATACION_PERSONAL' && (
            <p role="note" className="mt-3 rounded-lg bg-surface px-3 py-2 text-xs leading-relaxed text-ink-600">
              Se mantiene el sueldo básico vigente al ejecutar la simulación durante todo el periodo; SAFE no anticipa cambios futuros ni mínimos sectoriales.
            </p>
          )}
        </Card>
      ) : simulacion.codigo_escenario === 'CONTRATACION_PERSONAL' ? (
        <p role="note" className="rounded-lg border border-amber-brand/30 bg-amber-brand/8 p-3 text-sm text-ink-700">
          Esta simulación anterior no guardó los parámetros normativos utilizados; consérvala solo como referencia histórica.
        </p>
      ) : null}

      {simulacion.base_financiera && (
        <p role="note" className="rounded-lg border border-line bg-surface p-3 text-sm text-ink-700">
          Los valores iniciales de esta simulación se sugirieron con el cierre de {formatMesLargo(simulacion.base_financiera.periodo)} (versión {simulacion.base_financiera.version}).
        </p>
      )}

      {secundarios.length > 0 && (
        <div
          className={cn(
            'stagger-children grid grid-cols-1 gap-4 sm:grid-cols-2',
            secundarios.length >= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2',
          )}
        >
          {secundarios.map((r) => {
            const esCosto = r.codigo === 'COSTO_TOTAL'
            return (
              <Card key={r.id} className="flex flex-col gap-2.5 p-5">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      'size-2.5 shrink-0 rounded-full',
                      esCosto ? 'bg-amber-brand' : r.codigo === 'INGRESO_ADICIONAL' ? 'bg-emerald-brand' : 'bg-navy-500',
                    )}
                  />
                  <p className="text-sm font-semibold text-ink-700">{r.nombre}</p>
                  <AyudaInfo tema={r.nombre} texto={AYUDA_SIMULADOR.resultados[r.codigo] || AYUDA_SIMULADOR.resultadoGenerico} />
                </div>
                <p className="num text-[28px] font-bold leading-none tracking-tight text-ink-900">
                  {formatearValor(r.value, r.tipo_resultado)}
                </p>
              </Card>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card as="section" padding="lg" className="lg:col-span-3">
          <h2 className="text-lg font-semibold">Valores usados</h2>
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {simulacion.inputs.map((i) => (
              <div key={i.id} className="flex flex-col gap-1 border-l-2 border-line pl-3">
                <dt className="text-[13px] leading-snug text-ink-500">{i.nombre}</dt>
                <dd className="num text-xl font-semibold text-ink-900">
                  {etiquetaGuardada(i.codigo, i.value, simulacion) ?? formatearValor(i.value, i.tipo_dato)}
                  {i.tipo_dato === 'NUMERO' && i.unidad && i.codigo !== 'inicioEnMeses' ? (
                    <>{' '}<span className="text-sm font-medium text-ink-500">{i.unidad}</span></>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card as="section" padding="lg" className="lg:col-span-2">
          <h2 className="text-lg font-semibold">Cómo se calcula</h2>
          <ul className="mt-4 flex flex-col gap-3 text-sm leading-relaxed text-ink-700">
            {simulacion.results.map((r) => (
              <li key={r.id}>
                <span className="block font-semibold text-ink-900">{r.nombre}</span>
                {r.explicacion}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <p className="flex gap-3 rounded-xl border border-line bg-surface p-4 text-[13px] leading-relaxed text-ink-700">
        <Info className="mt-0.5 size-4 shrink-0 text-ink-500" aria-hidden />
        {simulacion.disclaimer}
      </p>

      <div className="flex flex-wrap justify-end gap-2.5 print:hidden">
        <button
          type="button"
          onClick={onVolver}
          className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {textoVolver}
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white transition-colors hover:bg-navy-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Download className="size-4" aria-hidden />
          Exportar PDF
        </button>
      </div>
    </section>
  )
}
