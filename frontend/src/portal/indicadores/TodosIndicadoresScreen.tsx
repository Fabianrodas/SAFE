import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getCompanyFinancialIndicators,
  getMyFinancialRecords,
  type FinancialDraftRecord,
  type PersistedFinancialIndicator,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import type { FactorIndicador, SemaforoIndicador } from '@/portal/types'
import { calcularIndicadores } from '@/portal/financiero/calculo'
import { formatPeriodo } from '@/portal/financiero/formato'
import { registroDesdeBorrador } from '@/portal/financiero/wizard-steps'
import { Badge } from '@/portal/components/Badge'

const FACTOR_LABEL: Record<FactorIndicador, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}

const SEMAFORO_BADGE: Record<SemaforoIndicador, string> = {
  VERDE: 'bg-emerald-soft text-emerald-deep',
  AMARILLO: 'bg-amber-soft text-amber-deep',
  ROJO: 'bg-danger-soft text-destructive',
  NO_DISPONIBLE: 'bg-surface text-ink-500',
}

export function TodosIndicadoresScreen() {
  const navigate = useNavigate()
  const { empresaActiva, registrosFinancieros, companyContextLoading, companyContextUnavailable } = usePortalData()
  const [busqueda, setBusqueda] = useState('')
  const [factorFiltro, setFactorFiltro] = useState<'todos' | FactorIndicador>('todos')
  const [semaforoFiltro, setSemaforoFiltro] = useState<'todos' | SemaforoIndicador>('todos')
  const [persistidos, setPersistidos] = useState<{ recordId: string; rows: PersistedFinancialIndicator[] } | null>(null)
  const [apiError, setApiError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [registrosPersistidos, setRegistrosPersistidos] = useState<{
    companyId: string
    rows: ReturnType<typeof registroDesdeBorrador>[]
  } | null>(null)
  const [recordsApiError, setRecordsApiError] = useState(false)
  const [recordsRetry, setRecordsRetry] = useState(0)

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    getMyFinancialRecords()
      .then((rows: FinancialDraftRecord[]) => {
        if (!cancelled) {
          setRegistrosPersistidos({
            companyId: empresaActiva.id,
            rows: rows.map(registroDesdeBorrador),
          })
          setRecordsApiError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRegistrosPersistidos(null)
          setRecordsApiError(true)
        }
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, recordsRetry, companyContextLoading, companyContextUnavailable])

  const registros = registrosPersistidos?.companyId === empresaActiva.id
    ? registrosPersistidos.rows
    : registrosFinancieros[empresaActiva.id] ?? []
  const registro = [...registros].filter((r) => r.estado === 'VIGENTE').sort((a, b) => b.periodo.localeCompare(a.periodo))[0]
  const currentRecordId = registro?.id

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    if (!currentRecordId || !/^[0-9a-f-]{36}$/i.test(currentRecordId)) return
    let cancelled = false
    getCompanyFinancialIndicators(empresaActiva.id, currentRecordId)
      .then((rows) => {
        if (!cancelled) {
          setPersistidos({ recordId: currentRecordId, rows })
          setApiError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPersistidos(null)
          setApiError(true)
        }
      })
    return () => { cancelled = true }
  }, [empresaActiva.id, currentRecordId, retry, companyContextLoading, companyContextUnavailable])

  // Memoize calcularIndicadores result on registro (MUST be unconditional, before early return)
  const indicadores = useMemo(() => {
    if (!registro) return []
    const locales = calcularIndicadores(registro)
    if (persistidos?.recordId !== registro.id) return locales
    return persistidos.rows.flatMap((row) => {
      const local = locales.find((item) => item.codigo === row.codigo)
      if (!local) return []
      const unavailable = row.valor === null
      const value = unavailable ? 0 : Number(row.valor)
      const formatted = unavailable
        ? 'No disponible'
        : row.unidad === 'PORCENTAJE'
          ? `${(value * 100).toFixed(1)}%`
          : row.unidad === 'DIAS'
            ? `${Math.round(value)} días`
            : row.unidad === 'VECES'
              ? `${value.toFixed(2)}x`
              : value.toFixed(2)
      return [{
        ...local,
        nombre: row.nombre,
        valor: value,
        valorFormateado: formatted,
        semaforo: unavailable || row.semaforo === null ? 'NO_DISPONIBLE' as const : row.semaforo,
      }]
    })
  }, [registro, persistidos])

  // Memoize filtrados with stable indicadores reference (MUST be unconditional, before early return)
  const filtrados = useMemo(() => {
    const q = busqueda.toLowerCase()
    return indicadores.filter((i) => {
      if (factorFiltro !== 'todos' && i.factor !== factorFiltro) return false
      if (semaforoFiltro !== 'todos' && i.semaforo !== semaforoFiltro) return false
      return !q || i.nombre.toLowerCase().includes(q) || i.codigo.toLowerCase().includes(q)
    })
  }, [indicadores, factorFiltro, semaforoFiltro, busqueda])

  // Early return for empty state - now safe because all hooks have already run
  if (!registro) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Todos los indicadores</h1>
        <button type="button" onClick={() => navigate('/app/indicadores')} className="flex items-center gap-1.5 text-[13px] font-semibold text-navy-500">
          ← Indicadores
        </button>
        {recordsApiError ? (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <span>No pudimos cargar los periodos guardados.</span>
            <button type="button" onClick={() => setRecordsRetry((attempt) => attempt + 1)} className="font-semibold underline">Reintentar</button>
          </div>
        ) : (
          <p className="text-[14px] text-ink-700">{empresaActiva.nombre} todavía no tiene periodos vigentes.</p>
        )}
      </section>
    )
  }

  const indicadoresActuales = persistidos?.recordId === registro.id

  const grupos = (['LIQUIDEZ', 'SOLVENCIA', 'GESTION', 'RENTABILIDAD'] as FactorIndicador[])
    .map((factor) => ({ factor, items: filtrados.filter((i) => i.factor === factor) }))
    .filter((g) => g.items.length > 0)

  return (
    <section className="flex flex-col gap-5">
      <div>
        <button type="button" onClick={() => navigate('/app/indicadores')} className="flex items-center gap-1.5 text-[13px] font-semibold text-navy-500">
          ← Indicadores
        </button>
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Todos los indicadores</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">Solo indicadores en fase MVP. {formatPeriodo(registro.periodo)}</p>
      </div>

      {apiError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Los valores visibles son provisionales porque no pudimos cargar los resultados guardados.</span>
          <button type="button" onClick={() => setRetry((attempt) => attempt + 1)} className="font-semibold underline">Reintentar</button>
        </div>
      ) : !indicadoresActuales ? (
        <p role="status" className="text-sm text-ink-500">Cargando resultados financieros guardados…</p>
      ) : (
        <p className="text-sm text-ink-500">Los indicadores y semáforos corresponden al cálculo guardado al confirmar el periodo.</p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">Buscar</label>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Nombre o código"
            className="min-h-10 w-full rounded-md border border-line bg-card px-2.5 text-[13px]"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">Factor</label>
          <select
            value={factorFiltro}
            onChange={(e) => setFactorFiltro(e.target.value as typeof factorFiltro)}
            className="min-h-10 rounded-md border border-line bg-card px-2.5 text-[13px]"
          >
            <option value="todos">Todos</option>
            <option value="LIQUIDEZ">Liquidez</option>
            <option value="SOLVENCIA">Solvencia</option>
            <option value="GESTION">Gestión</option>
            <option value="RENTABILIDAD">Rentabilidad</option>
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">Semáforo</label>
          <select
            value={semaforoFiltro}
            onChange={(e) => setSemaforoFiltro(e.target.value as typeof semaforoFiltro)}
            className="min-h-10 rounded-md border border-line bg-card px-2.5 text-[13px]"
          >
            <option value="todos">Todos</option>
            <option value="VERDE">Verde</option>
            <option value="AMARILLO">Amarillo</option>
            <option value="ROJO">Rojo</option>
            <option value="NO_DISPONIBLE">No disponible</option>
          </select>
        </div>
      </div>

      {grupos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line py-10 text-center text-[13.5px] text-ink-500">
          Ningún indicador coincide con los filtros.
        </p>
      ) : (
        grupos.map((g) => (
          <section key={g.factor} className="overflow-hidden rounded-xl border border-line bg-card">
            <h2 className="border-b border-line/70 bg-surface px-4.5 py-3.5 text-[16px] font-semibold">{FACTOR_LABEL[g.factor]}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-[13px]">
                <thead>
                  <tr className="text-left text-ink-500">
                    <th scope="col" className="px-4.5 py-2.5 text-[11px] font-semibold uppercase">Indicador</th>
                    <th scope="col" className="px-2 py-2.5 text-right text-[11px] font-semibold uppercase">Valor</th>
                    <th scope="col" className="px-2 py-2.5 text-[11px] font-semibold uppercase">Unidad</th>
                    <th scope="col" className="px-2 py-2.5 text-[11px] font-semibold uppercase">Semáforo</th>
                    <th scope="col" className="px-4.5 py-2.5 text-right text-[11px] font-semibold uppercase">Historial</th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((i) => {
                    return (
                      <tr key={i.codigo} className="border-t border-line/70">
                        <td className="px-4.5 py-2.5">
                          <span className="block font-semibold">{i.nombre}</span>
                          <span className="font-mono text-[10.5px] text-ink-500">{i.codigo}</span>
                        </td>
                        <td className="num px-2 py-2.5 text-right font-semibold">{i.valorFormateado}</td>
                        <td className="px-2 py-2.5 text-[12.5px] text-ink-700">{i.unidad}</td>
                        <td className="px-2 py-2.5">
                          <Badge size="xs" className={SEMAFORO_BADGE[i.semaforo]}>{i.semaforo}</Badge>
                        </td>
                        <td className="px-4.5 py-2.5 text-right">
                          <button type="button" onClick={() => navigate('/app/indicadores/comparar')} className="font-semibold text-navy-600 underline">Comparar periodos</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </section>
  )
}
