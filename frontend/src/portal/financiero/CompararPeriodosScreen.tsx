import { Landmark, Receipt, TrendingUp, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { useNavigate } from 'react-router-dom'
import { usePortalData } from '@/portal/PortalDataContext'
import type { IndicadorCalculado, RegistroFinanciero } from '@/portal/types'
import { activoTotal, calcularIndicadores, gastosTotales, utilidadNeta } from './calculo'
import { Card } from '@/portal/components/Card'
import { formatPeriodo, formatUSD } from './formato'
import { PASOS_CAMPOS, registroDesdeBorrador } from './wizard-steps'
import { getCompanyFinancialRecordComparison, getMyFinancialRecords, type FinancialIndicatorComparison } from '@/api/public'
import { DivergingBars, formatValor } from '@/portal/viz'
import { Migas } from '@/portal/components/Migas'
import { AYUDA_FINANCIERO_VISTAS } from './ayudas-vistas'
import { vigentesPorPeriodo } from './viz-model'

const INDICADORES_PRINCIPALES = ['LIQ_01', 'SOL_01', 'REN_04', 'REN_08']

// paso 2 = Activo, paso 5 = Ingreso -> un aumento es positivo
// paso 3 = Pasivo, pasos 6 y 7 = Costos y gastos -> un aumento no es favorable
const SECCIONES_CONCEPTO: { titulo: string; pasos: (2 | 3 | 5 | 6 | 7)[] }[] = [
  { titulo: 'Activo', pasos: [2] },
  { titulo: 'Pasivo', pasos: [3] },
  { titulo: 'Ingresos, costos y gastos', pasos: [5, 6, 7] },
]

function variacion(a: number, b: number, mejorSiMayor = true): { dif: number; pct: number; fg: string } {
  const dif = b - a
  const pct = a === 0 ? 0 : dif / Math.abs(a)
  const esFavorable = mejorSiMayor ? dif >= 0 : dif <= 0
  return { dif, pct, fg: esFavorable ? 'text-emerald-deep' : 'text-destructive' }
}

function formatVariacionIndicador(dif: number, unidad: IndicadorCalculado['unidad']): string {
  switch (unidad) {
    case 'PORCENTAJE':
      return `${(dif * 100).toFixed(1)} pp`
    case 'DIAS':
      return `${Math.round(dif)} días`
    case 'RATIO':
    case 'VECES':
    default:
      return dif.toFixed(2)
  }
}

export function CompararPeriodosScreen() {
  const navigate = useNavigate()
  const { empresaActiva, registrosFinancieros, companyContextLoading, companyContextUnavailable, isReadOnlyTour } = usePortalData()
  const [remotos, setRemotos] = useState<{ companyId: string; rows: RegistroFinanciero[] } | null>(null)
  const [seleccion, setSeleccion] = useState<{ companyId: string; idA: string; idB: string } | null>(null)
  const [comparacion, setComparacion] = useState<{ key: string; value: FinancialIndicatorComparison } | null>(null)
  const [comparacionError, setComparacionError] = useState(false)
  const [retryComparacion, setRetryComparacion] = useState(0)

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getMyFinancialRecords()
      .then((rows) => { if (!cancelled) setRemotos({ companyId: empresaActiva.id, rows: rows.map(registroDesdeBorrador) }) })
      .catch(() => { if (!cancelled) setRemotos(null) })
    return () => { cancelled = true }
  }, [empresaActiva.id, companyContextLoading, companyContextUnavailable])

  const fuente = remotos?.companyId === empresaActiva.id ? remotos.rows : registrosFinancieros[empresaActiva.id] ?? []
  const opciones = vigentesPorPeriodo(fuente)

  const valida = seleccion?.companyId === empresaActiva.id
    && opciones.some((r) => r.id === seleccion.idA)
    && opciones.some((r) => r.id === seleccion.idB)
  const idA = valida ? seleccion.idA : opciones[1]?.id ?? opciones[0]?.id ?? ''
  const idB = valida ? seleccion.idB : opciones[0]?.id ?? ''
  const comparisonKey = `${empresaActiva.id}:${idA}:${idB}`
  const setIdA = (id: string) => setSeleccion({ companyId: empresaActiva.id, idA: id, idB })
  const setIdB = (id: string) => setSeleccion({ companyId: empresaActiva.id, idA, idB: id })

  useEffect(() => {
    if (isReadOnlyTour || !idA || !idB || idA === idB || companyContextLoading || companyContextUnavailable) {
      setComparacion(null)
      setComparacionError(false)
      return
    }
    let cancelled = false
    getCompanyFinancialRecordComparison(empresaActiva.id, idA, idB)
      .then((value) => {
        if (!cancelled) {
          setComparacion({ key: comparisonKey, value })
          setComparacionError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setComparacion(null)
          setComparacionError(true)
        }
      })
    return () => { cancelled = true }
  }, [
    empresaActiva.id,
    idA,
    idB,
    comparisonKey,
    retryComparacion,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
  ])

  const registroA = opciones.find((r) => r.id === idA)
  const registroB = opciones.find((r) => r.id === idB)

  if (opciones.length < 2 || !registroA || !registroB) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Comparar periodos</h1>
        <p className="text-[14px] text-ink-700">
          Necesitas al menos 2 periodos vigentes o reemplazados para comparar.
        </p>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  const etiqueta = (r: RegistroFinanciero) => `${formatPeriodo(r.periodo)} (v${r.version})`
  const mismoRegistro = idA === idB
  const comparison = comparacion?.key === comparisonKey ? comparacion.value : null

  const kpisResumen = [
    { titulo: 'Ingresos', icon: TrendingUp, a: registroA.ingresosOperacionales, b: registroB.ingresosOperacionales, mejorSiMayor: true },
    { titulo: 'Costos y gastos', icon: Receipt, a: gastosTotales(registroA), b: gastosTotales(registroB), mejorSiMayor: false },
    { titulo: 'Utilidad neta', icon: Wallet, a: utilidadNeta(registroA), b: utilidadNeta(registroB), mejorSiMayor: true },
    { titulo: 'Activo total', icon: Landmark, a: activoTotal(registroA), b: activoTotal(registroB), mejorSiMayor: true },
  ]

  const indicadoresA = calcularIndicadores(registroA)
  const indicadoresB = calcularIndicadores(registroB)
  const filasIndicadores = isReadOnlyTour
    ? INDICADORES_PRINCIPALES.flatMap((codigo) => {
        const iA = indicadoresA.find((item) => item.codigo === codigo)
        const iB = indicadoresB.find((item) => item.codigo === codigo)
        if (!iA || !iB || iA.valor === null || iB.valor === null) return []
        const { dif, fg } = variacion(iA.valor, iB.valor, iA.mejorSiMayor)
        return [{ nombre: iA.nombre, a: iA.valorFormateado, b: iB.valorFormateado, dif: formatVariacionIndicador(dif, iA.unidad), fg }]
      })
    : comparison?.indicadores
        .filter((row) => INDICADORES_PRINCIPALES.includes(row.codigo))
        .map((row) => {
          const a = row.a.estado_calculo === 'CALCULADO' ? Number(row.a.valor) : null
          const b = row.b.estado_calculo === 'CALCULADO' ? Number(row.b.valor) : null
          if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) {
            return {
              nombre: row.nombre,
              a: row.a.estado_calculo === 'NO_INTERPRETABLE' ? 'No interpretable' : 'Sin dato',
              b: row.b.estado_calculo === 'NO_INTERPRETABLE' ? 'No interpretable' : 'Sin dato',
              dif: '—',
              fg: 'text-ink-500',
            }
          }
          const unidad = row.unidad ?? 'RATIO'
          const { dif, fg } = variacion(a, b, row.mejor_si_mayor ?? true)
          return {
            nombre: row.nombre,
            a: formatValor(a, unidad === 'DIAS' ? 'DIAS' : unidad === 'PORCENTAJE' ? 'PORCENTAJE' : 'VECES'),
            b: formatValor(b, unidad === 'DIAS' ? 'DIAS' : unidad === 'PORCENTAJE' ? 'PORCENTAJE' : 'VECES'),
            dif: formatVariacionIndicador(dif, unidad),
            fg,
          }
        }) ?? []

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Migas etiqueta="Estados financieros" actual="Comparar periodos" to="/app/financiero" />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Comparar periodos</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          {etiqueta(registroA)} frente a {etiqueta(registroB)} · solo registros vigentes
        </p>
      </div>

      <Card as="section">
        <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-semibold text-ink-700">Periodo A</label>
            <select
              value={idA}
              onChange={(e) => setIdA(e.target.value)}
              className="min-h-11 w-full rounded-md border border-line bg-card px-2.5 text-[14px]"
            >
              {opciones.map((o) => (
                <option key={o.id} value={o.id}>
                  {etiqueta(o)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-semibold text-ink-700">Periodo B</label>
            <select
              value={idB}
              onChange={(e) => setIdB(e.target.value)}
              className="min-h-11 w-full rounded-md border border-line bg-card px-2.5 text-[14px]"
            >
              {opciones.map((o) => (
                <option key={o.id} value={o.id}>
                  {etiqueta(o)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {mismoRegistro && (
          <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] font-semibold text-destructive">
            Selecciona dos periodos distintos para comparar.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {kpisResumen.map((k) => {
          const { dif, fg } = variacion(k.a, k.b, k.mejorSiMayor)
          return (
            <Card key={k.titulo}>
              <div className="flex items-center gap-1.5 text-ink-500">
                <k.icon className="h-3.5 w-3.5" aria-hidden="true" />
                <p className="text-[12.5px] font-semibold text-ink-700">{k.titulo}</p>
              </div>
              <div className="mt-2.5 flex items-baseline gap-2">
                <span className="num text-[13px] text-ink-500">{formatUSD(k.a)}</span>
                <span aria-hidden="true" className="text-ink-500">→</span>
                <span className="num font-display text-xl font-bold">{formatUSD(k.b)}</span>
              </div>
              <p className={`num mt-1.5 text-[13px] font-semibold ${fg}`}>
                {dif >= 0 ? '+' : ''}
                {formatUSD(dif)}
              </p>
            </Card>
          )
        })}
      </div>

      <Card as="section" padding="lg">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[16px] font-semibold">Indicadores principales</h2>
          <AyudaInfo tema="Comparar periodos" texto={AYUDA_FINANCIERO_VISTAS.compararPeriodos} />
        </div>
        {!isReadOnlyTour && !comparison && (
          <p className="mt-2 text-[13px] text-ink-700">
            {comparacionError ? (
              <span role="alert" className="flex flex-wrap items-center gap-2">
                No pudimos cargar los indicadores guardados de estos periodos.
                <button type="button" onClick={() => setRetryComparacion((attempt) => attempt + 1)} className="font-semibold text-navy-600 underline">Reintentar</button>
              </span>
            ) : <span role="status">Cargando indicadores guardados…</span>}
          </p>
        )}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-ink-500">
                <th scope="col" className="px-2 py-2 text-[11px] font-semibold uppercase">Indicador</th>
                <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Periodo A</th>
                <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Periodo B</th>
                <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Variación</th>
              </tr>
            </thead>
            <tbody>
              {filasIndicadores.map((f) => (
                <tr key={f.nombre} className="border-t border-line/70">
                  <td className="px-2 py-2 font-medium">{f.nombre}</td>
                  <td className="num px-2 py-2 text-right">{f.a}</td>
                  <td className="num px-2 py-2 text-right font-semibold">{f.b}</td>
                  <td className={`num px-2 py-2 text-right ${f.fg}`}>{f.dif}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {SECCIONES_CONCEPTO.map((seccion) => {
        const campos = seccion.pasos.flatMap((paso) => PASOS_CAMPOS[paso].map((campo) => ({ campo, paso })))
        const filasDivergentes = campos
          .map(({ campo, paso }) => {
            const a = registroA[campo.key] as number
            const b = registroB[campo.key] as number
            const dif = b - a
            // Activo (2) e Ingreso (5): un aumento es favorable. Pasivo (3) y Gasto (7): un aumento no lo es.
            const mejorSiMayor = paso === 2 || paso === 5
            return { id: campo.key, etiqueta: campo.label, variacion: dif, favorable: dif === 0 ? null : mejorSiMayor ? dif > 0 : dif < 0, a, b }
          })
          .filter((f) => f.variacion !== 0)
          .sort((x, y) => Math.abs(y.variacion) - Math.abs(x.variacion))
        return (
        <Card as="section" key={seccion.titulo} padding="lg">
          <h2 className="text-[16px] font-semibold">{seccion.titulo}</h2>
          {!mismoRegistro && filasDivergentes.length > 0 && (
            <div className="mt-3">
              <div className="mb-2 flex items-center gap-1.5">
                <p className="text-[13px] text-ink-500">Rubros que cambiaron de A a B, en dólares y de mayor a menor.</p>
                <AyudaInfo tema="Barras de variación" texto={AYUDA_FINANCIERO_VISTAS.compararPeriodos} />
              </div>
              <DivergingBars titulo={`Variación de ${seccion.titulo.toLowerCase()}`} filas={filasDivergentes} unidad="MONEDA" />
            </div>
          )}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-ink-500">
                  <th scope="col" className="px-2 py-2 text-[11px] font-semibold uppercase">Concepto</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Periodo A</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Periodo B</th>
                  <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Variación</th>
                </tr>
              </thead>
              <tbody>
                {seccion.pasos
                  .flatMap((paso) => PASOS_CAMPOS[paso].map((campo) => ({ campo, paso })))
                  .map(({ campo, paso }) => {
                  const a = registroA[campo.key] as number
                  const b = registroB[campo.key] as number
                  // Activo (2) e Ingreso (5): un aumento es favorable. Pasivo (3) y Gasto (7): un aumento no lo es.
                  const mejorSiMayor = paso === 2 || paso === 5
                  const { dif, fg } = variacion(a, b, mejorSiMayor)
                  return (
                    <tr key={campo.key} className="border-t border-line/70">
                      <td className="px-2 py-2 font-medium">{campo.label}</td>
                      <td className="num px-2 py-2 text-right">{formatUSD(a)}</td>
                      <td className="num px-2 py-2 text-right font-semibold">{formatUSD(b)}</td>
                      <td className={`num px-2 py-2 text-right ${fg}`}>
                        {dif >= 0 ? '+' : ''}
                        {formatUSD(dif)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
        )
      })}
    </section>
  )
}
