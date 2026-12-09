import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CalendarDays, Download, Plus, RefreshCw, Wallet } from 'lucide-react'
import {
  cancelCashMovement,
  createCashMovement,
  exportCompanyCashFlow,
  getCompanyCashFlow,
  recordCashSettlement,
  reverseCashSettlement,
  setCashOpeningBalance,
  updateCashMovement,
  type CashFlowResponse,
  type CashMovementFilters,
  type CashMovementItem,
  type CashMovementState,
  type CashMovementWrite,
  type CashSettlementWrite,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { MovimientoCajaDialog } from './MovimientoCajaDialog'
import { hoyEcuador } from '@/lib/fecha-ecuador'
import { fechaVisible, formatUsd, labelEstado } from './modelo'

type ModalState = { mode: 'movement'; movement?: CashMovementItem; linkedObligation?: string } | { mode: 'settlement'; movement: CashMovementItem } | null

function ProyeccionChart({ flow }: { flow: CashFlowResponse }) {
  const values = flow.proyeccion.map((point) => Number(point.saldo_cierre))
  const low = Math.min(0, ...values)
  const high = Math.max(1, ...values)
  const span = high - low || 1
  const points = values.map((value, index) => {
    const x = 18 + index * (684 / Math.max(1, values.length - 1))
    const y = 176 - ((value - low) / span) * 150
    return `${x},${y}`
  }).join(' ')
  const areaPoints = `18,184 ${points} 702,184`
  return (
    <section aria-labelledby="cash-projection-heading" className="rounded-2xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="cash-projection-heading" className="font-display text-lg font-bold text-ink-900">Saldo de cierre día a día</h2>
          <p className="mt-1 text-sm text-ink-600">Proyección desde {fechaVisible(flow.fecha_corte)} hasta {fechaVisible(flow.fecha_fin_proyeccion)}.</p>
        </div>
        <span className="rounded-full bg-navy-50 px-2.5 py-1 text-xs font-semibold text-navy-700">31 días</span>
      </div>
      <div className="mt-4 overflow-hidden rounded-xl bg-surface/60 p-2">
        <svg role="img" aria-label={`Proyección de caja: ${formatUsd(flow.proyeccion[0]?.saldo_cierre ?? '0')} hoy y ${formatUsd(flow.saldo_proyectado_30_dias)} al día 30`} viewBox="0 0 720 200" className="h-44 w-full sm:h-52">
          <defs><linearGradient id="cash-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--color-navy-500)" stopOpacity=".2" /><stop offset="100%" stopColor="var(--color-navy-500)" stopOpacity="0" /></linearGradient></defs>
          {[0, 1, 2, 3].map((line) => <line key={line} x1="18" x2="702" y1={26 + line * 50} y2={26 + line * 50} stroke="var(--color-line)" strokeDasharray="4 5" />)}
          <polygon points={areaPoints} fill="url(#cash-area)" />
          <polyline points={points} fill="none" stroke="var(--color-navy-600)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {flow.proyeccion[0] && <circle cx="18" cy={176 - ((Number(flow.proyeccion[0].saldo_cierre) - low) / span) * 150} r="4" fill="var(--color-navy-700)" />}
          {flow.proyeccion[flow.proyeccion.length - 1] && <circle cx="702" cy={176 - ((Number(flow.proyeccion[flow.proyeccion.length - 1]!.saldo_cierre) - low) / span) * 150} r="4" fill="var(--color-navy-700)" />}
        </svg>
        <div className="flex justify-between px-2 text-xs text-ink-500"><span>Hoy</span><span>Día 30</span></div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-navy-700">Ver tabla de saldos diarios</summary>
        <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-surface text-xs uppercase text-ink-600"><tr><th className="px-3 py-2">Fecha</th><th className="px-3 py-2 text-right">Saldo de cierre</th></tr></thead><tbody>{flow.proyeccion.map((point) => <tr key={point.fecha} className="border-t border-line/70"><td className="px-3 py-2">{fechaVisible(point.fecha)}</td><td className="num px-3 py-2 text-right">{formatUsd(point.saldo_cierre)}</td></tr>)}</tbody></table>
        </div>
      </details>
    </section>
  )
}

function TarjetaSaldo({ label, amount, note, emphasis = false }: { label: string; amount: string; note: string; emphasis?: boolean }) {
  return (
    <article className={`rounded-2xl border p-4 sm:p-5 ${emphasis ? 'border-navy-600 bg-navy-700 text-white' : 'border-line bg-card text-ink-900'}`}>
      <p className={`text-sm font-medium ${emphasis ? 'text-white/75' : 'text-ink-600'}`}>{label}</p>
      <p className="num mt-2 font-display text-[26px] font-bold leading-tight sm:text-[30px]">{formatUsd(amount)}</p>
      <p className={`mt-2 text-xs ${emphasis ? 'text-white/75' : 'text-ink-500'}`}>{note}</p>
    </article>
  )
}

/** EMP-02/EMP-03: al cambiar de empresa se vuelve a montar; no queda estado de la anterior. */
export function CajaScreen() {
  const { empresaActiva } = usePortalData()
  return <CajaScreenForCompany key={empresaActiva.id} />
}

function CajaScreenForCompany() {
  const { empresaActiva, isReadOnlyTour, companyContextLoading, companyContextUnavailable, tourData } = usePortalData()
  const today = hoyEcuador()
  const [flow, setFlow] = useState<CashFlowResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [modal, setModal] = useState<ModalState>(null)
  const [saving, setSaving] = useState(false)
  const [mutationError, setMutationError] = useState<string | null>(null)
  const [openingAmount, setOpeningAmount] = useState('')
  const [openingDate, setOpeningDate] = useState(today)
  const [openingSaving, setOpeningSaving] = useState(false)
  const [openingError, setOpeningError] = useState<string | null>(null)
  const [filters, setFilters] = useState<CashMovementFilters>({ fecha_corte: today })
  const demoCashFlow = tourData?.cashFlowTourExample
  const tourFlow = useMemo(() => demoCashFlow?.() ?? null, [demoCashFlow])

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    let cancelled = false
    if (isReadOnlyTour) {
      void Promise.resolve(tourFlow).then((data) => {
        if (!cancelled) { setFlow(data); setLoading(false); setError(null) }
      })
      return () => { cancelled = true }
    }
    getCompanyCashFlow(empresaActiva.id, { ...filters, fecha_corte: today })
      .then((data) => {
        if (!cancelled) {
          setFlow(data)
          setOpeningAmount(data.saldo_inicial?.monto ?? '')
          setOpeningDate(data.saldo_inicial?.fecha_corte ?? today)
          setError(null)
        }
      })
      .catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'No pudimos cargar la caja.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [companyContextLoading, companyContextUnavailable, empresaActiva.id, filters, isReadOnlyTour, retry, today, tourFlow])

  const filteredFlow = useMemo(() => {
    if (!flow || isReadOnlyTour) return flow
    const movements = flow.movimientos.filter((item) => {
      if (filters.fecha_desde && item.fecha_prevista < filters.fecha_desde) return false
      if (filters.fecha_hasta && item.fecha_prevista > filters.fecha_hasta) return false
      if (filters.tipo && item.tipo !== filters.tipo) return false
      if (filters.estado && item.estado !== filters.estado) return false
      return true
    })
    return { ...flow, movimientos: movements }
  }, [filters, flow, isReadOnlyTour])

  const refresh = () => { setError(null); setLoading(true); setRetry((value) => value + 1) }
  const clearModalError = () => setMutationError(null)
  const saveMovement = async (payload: CashMovementWrite) => {
    setSaving(true); clearModalError()
    try {
      if (modal?.mode === 'movement' && modal.movement?.revision !== null && modal.movement?.revision !== undefined) {
        await updateCashMovement(empresaActiva.id, modal.movement.movimiento_id, { ...payload, revision: modal.movement.revision })
      } else {
        await createCashMovement(empresaActiva.id, payload)
      }
      setModal(null); refresh()
    } catch (reason) { setMutationError(reason instanceof Error ? reason.message : 'No pudimos guardar el movimiento.') }
    finally { setSaving(false) }
  }
  const saveSettlement = async (payload: CashSettlementWrite) => {
    if (modal?.mode !== 'settlement') return
    setSaving(true); clearModalError()
    try {
      await recordCashSettlement(empresaActiva.id, modal.movement.movimiento_id, payload)
      setModal(null); refresh()
    } catch (reason) { setMutationError(reason instanceof Error ? reason.message : 'No pudimos registrar el pago.') }
    finally { setSaving(false) }
  }
  const saveModal = (payload: CashMovementWrite | CashSettlementWrite) => {
    if (modal?.mode === 'settlement') void saveSettlement(payload as CashSettlementWrite)
    else void saveMovement(payload as CashMovementWrite)
  }
  const saveOpening = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setOpeningSaving(true); setOpeningError(null)
    try {
      await setCashOpeningBalance(empresaActiva.id, {
        monto: openingAmount.trim(), fecha_corte: openingDate,
        ...(flow?.saldo_inicial ? { revision: flow.saldo_inicial.revision } : {}),
      })
      refresh()
    } catch (reason) { setOpeningError(reason instanceof Error ? reason.message : 'No pudimos guardar el saldo inicial.') }
    finally { setOpeningSaving(false) }
  }
  const exportCsv = async () => {
    try {
      const blob = await exportCompanyCashFlow(empresaActiva.id, { ...filters, fecha_corte: today })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = `safe-caja-${today}.csv`; link.click()
      URL.revokeObjectURL(url)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No pudimos exportar el archivo.') }
  }
  const cancelMovement = async (movement: CashMovementItem) => {
    if (!movement.revision || !window.confirm(`¿Cancelar “${movement.concepto}”? Quedará guardado en el historial.`)) return
    try { await cancelCashMovement(empresaActiva.id, movement.movimiento_id, movement.revision); refresh() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No pudimos cancelar el movimiento.') }
  }
  const reverseSettlement = async (movement: CashMovementItem, executionId: string) => {
    if (!window.confirm('¿Revertir esta ejecución? Se agregará un evento compensatorio al historial.')) return
    try {
      await reverseCashSettlement(empresaActiva.id, movement.movimiento_id, executionId, { fecha_efectiva: today })
      refresh()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No pudimos revertir la ejecución.') }
  }

  const obligationOptions = (flow?.movimientos ?? [])
    .filter((item) => item.origen === 'OBLIGACION' && item.obligacion && item.monto_pendiente !== '0.00')
    .map((item) => ({ id: item.obligacion!.obligacion_empresa_id, label: `${item.obligacion!.nombre} · ${formatUsd(item.monto_pendiente)} · ${item.obligacion!.estado_monto}` }))

  if (companyContextUnavailable) return <div role="alert" className="rounded-xl border border-line bg-card p-5 text-sm text-ink-700">No pudimos identificar la empresa activa. Vuelve a cargar el portal.</div>
  if (companyContextLoading || loading) return <section className="animate-pulse space-y-4" aria-label="Cargando caja"><div className="h-10 w-64 rounded bg-surface" /><div className="grid gap-3 sm:grid-cols-3"><div className="h-28 rounded-2xl bg-surface" /><div className="h-28 rounded-2xl bg-surface" /><div className="h-28 rounded-2xl bg-surface" /></div><div className="h-72 rounded-2xl bg-surface" /></section>
  if (error && !flow) return <section role="alert" className="rounded-xl border border-destructive/25 bg-card p-5"><p className="text-sm text-destructive">{error}</p><button type="button" onClick={refresh} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold"><RefreshCw className="size-4" aria-hidden="true" />Reintentar</button></section>
  if (!flow || !filteredFlow) return null

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.12em] text-navy-700"><Wallet className="size-4" aria-hidden="true" />Liquidez diaria</p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-tight text-ink-900">Caja de {empresaActiva.nombre}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-600">Organiza cobros, pagos y obligaciones para anticipar cuánto efectivo tendrás disponible.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportCsv} disabled={isReadOnlyTour} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-sm font-semibold text-ink-700 hover:bg-surface disabled:opacity-50"><Download className="size-4" aria-hidden="true" />Exportar CSV</button>
          <button type="button" onClick={() => { setMutationError(null); setModal({ mode: 'movement' }) }} disabled={isReadOnlyTour} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy-600 px-4 text-sm font-semibold text-white hover:bg-navy-700 disabled:opacity-50"><Plus className="size-4" aria-hidden="true" />Nuevo movimiento</button>
        </div>
      </header>

      {isReadOnlyTour && <aside className="rounded-xl border border-navy-200 bg-navy-50 px-4 py-3 text-sm text-navy-900"><strong>Ejemplo de recorrido.</strong> Estos datos son ilustrativos y no se guardan.</aside>}
      {error && <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}

      <div className="grid gap-3 sm:grid-cols-3">
        <TarjetaSaldo label="Saldo real" amount={flow.saldo_real} note="Saldo inicial más movimientos ejecutados." />
        <TarjetaSaldo label="Saldo proyectado a 30 días" amount={flow.saldo_proyectado_30_dias} note="Incluye los movimientos pendientes y obligaciones estimadas." emphasis />
        <article className="rounded-2xl border border-line bg-card p-4 sm:p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-ink-600"><CalendarDays className="size-4" aria-hidden="true" />Saldo inicial</div>
          {isReadOnlyTour ? <p className="num mt-2 font-display text-[26px] font-bold text-ink-900">{formatUsd(flow.saldo_inicial?.monto ?? '0')}</p> : (
            <form onSubmit={saveOpening} className="mt-2 flex flex-wrap items-end gap-2">
              <label className="min-w-28 flex-1 text-xs font-medium text-ink-600">Monto USD<input required type="number" min="0" step="0.01" inputMode="decimal" value={openingAmount} onChange={(event) => setOpeningAmount(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-3 text-sm text-ink-900" /></label>
              <label className="min-w-32 flex-1 text-xs font-medium text-ink-600">Fecha de corte<input required type="date" value={openingDate} onChange={(event) => setOpeningDate(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2 text-sm text-ink-900" /></label>
              <button disabled={openingSaving} className="min-h-10 rounded-lg border border-line px-3 text-xs font-semibold text-ink-800 hover:bg-surface disabled:opacity-50">{openingSaving ? 'Guardando…' : flow.saldo_inicial ? 'Actualizar' : 'Guardar'}</button>
              {openingError && <span role="alert" className="basis-full text-xs text-destructive">{openingError}</span>}
            </form>
          )}
          <p className="mt-2 text-xs text-ink-500">La base desde la que se calculan los saldos.</p>
        </article>
      </div>

      <ProyeccionChart flow={flow} />

      {flow.obligaciones_sin_monto.length > 0 && <aside className="rounded-xl border border-amber-brand/30 bg-amber-brand/10 p-4"><div className="flex gap-3"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-deep" aria-hidden="true" /><div><h2 className="font-semibold text-ink-900">Obligaciones pendientes de estimación</h2><p className="mt-1 text-sm text-ink-700">No se suman al saldo proyectado hasta contar con un monto verificable.</p><ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-800">{flow.obligaciones_sin_monto.map((item) => <li key={item.obligacion_empresa_id}>{item.nombre} <span className="text-ink-500">· vence {fechaVisible(item.fecha_limite)}</span></li>)}</ul></div></div></aside>}

      <section aria-labelledby="cash-movements-heading" className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="cash-movements-heading" className="font-display text-lg font-bold text-ink-900">Movimientos</h2><p className="mt-1 text-sm text-ink-600">Los movimientos vencidos siguen visibles, pero salen de la proyección hasta que actualices su fecha.</p></div><span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink-600">{filteredFlow.movimientos.length} registros</span></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-4">
          <label className="text-xs font-semibold text-ink-600">Desde<input type="date" value={filters.fecha_desde ?? ''} onChange={(event) => setFilters((current) => ({ ...current, fecha_desde: event.target.value || undefined }))} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2 text-sm font-normal text-ink-900" /></label>
          <label className="text-xs font-semibold text-ink-600">Hasta<input type="date" value={filters.fecha_hasta ?? ''} onChange={(event) => setFilters((current) => ({ ...current, fecha_hasta: event.target.value || undefined }))} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2 text-sm font-normal text-ink-900" /></label>
          <label className="text-xs font-semibold text-ink-600">Dirección<select value={filters.tipo ?? ''} onChange={(event) => setFilters((current) => ({ ...current, tipo: (event.target.value || undefined) as CashMovementFilters['tipo'] }))} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2 text-sm font-normal text-ink-900"><option value="">Todas</option><option value="COBRO">Cobros</option><option value="PAGO">Pagos</option></select></label>
          <label className="text-xs font-semibold text-ink-600">Estado<select value={filters.estado ?? ''} onChange={(event) => setFilters((current) => ({ ...current, estado: (event.target.value || undefined) as CashMovementState | undefined }))} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2 text-sm font-normal text-ink-900"><option value="">Todos</option><option value="PROGRAMADO">Programado</option><option value="PARCIAL">Parcial</option><option value="EJECUTADO">Ejecutado</option><option value="VENCIDO">Vencido</option><option value="CANCELADO">Cancelado</option></select></label>
        </div>
        {filteredFlow.movimientos.length === 0 ? <div className="mt-4 rounded-xl bg-surface/60 p-6 text-center"><p className="font-semibold text-ink-800">Aún no hay movimientos para estos filtros.</p><p className="mt-1 text-sm text-ink-600">Agrega un cobro o pago para empezar tu proyección.</p></div> : (
          <ul className="mt-4 flex flex-col divide-y divide-line/80">
            {filteredFlow.movimientos.map((item) => {
              const synthetic = item.revision === null
              const canEdit = !isReadOnlyTour && item.estado !== 'CANCELADO'
              const historial = item.historial ?? []
              const ejecuciones = item.ejecuciones ?? []
              return <li key={item.movimiento_id} className="py-4 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-start gap-3">
                  <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${item.tipo === 'COBRO' ? 'bg-emerald-brand/12 text-emerald-deep' : 'bg-amber-brand/15 text-amber-deep'}`}>{item.tipo === 'COBRO' ? <ArrowDownLeft className="size-4" aria-hidden="true" /> : <ArrowUpRight className="size-4" aria-hidden="true" />}</span>
                  <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-ink-900">{item.concepto}</h3><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.estado === 'VENCIDO' ? 'bg-destructive/10 text-destructive' : item.estado === 'EJECUTADO' ? 'bg-emerald-brand/12 text-emerald-deep' : 'bg-surface text-ink-600'}`}>{labelEstado(item.estado)}</span>{item.origen === 'OBLIGACION' && <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[11px] font-semibold text-navy-700">Obligación · {item.obligacion?.estado_monto ?? 'estimado'}</span>}</div>
                    <p className="mt-1 text-xs text-ink-500">Previsto {fechaVisible(item.fecha_prevista)}{item.fecha_efectiva ? ` · Ejecutado ${fechaVisible(item.fecha_efectiva)}` : ''}{item.obligacion ? ` · ${item.obligacion.codigo}` : ''}</p>
                    {Number(item.monto_ejecutado) > 0 && <p className="mt-1 text-xs text-ink-600">Ejecutado {formatUsd(item.monto_ejecutado)} de {formatUsd(item.monto)}</p>}
                  </div>
                  <p className={`num shrink-0 font-display text-lg font-bold ${item.tipo === 'COBRO' ? 'text-emerald-deep' : 'text-ink-900'}`}>{item.tipo === 'PAGO' ? '−' : '+'}{formatUsd(item.monto_pendiente)}</p>
                </div>
                {historial.length > 0 && <details className="ml-12 mt-2"><summary className="cursor-pointer text-xs font-semibold text-navy-700">Ver historial de correcciones ({historial.length})</summary><ul className="mt-2 space-y-1 text-xs text-ink-600">{historial.map((event, index) => <li key={index}>{String(event.accion)} · {String(event.fecha ?? '')}</li>)}</ul></details>}
                {ejecuciones.length > 0 && <details className="ml-12 mt-2"><summary className="cursor-pointer text-xs font-semibold text-navy-700">Ver ejecuciones y reversiones ({ejecuciones.length})</summary><ul className="mt-2 space-y-2">{ejecuciones.map((event) => <li key={event.ejecucion_id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600"><span>{event.tipo_evento === 'REVERSO' ? 'Reversión' : 'Ejecución'} · {formatUsd(event.monto)} · {fechaVisible(event.fecha_efectiva)}</span>{!isReadOnlyTour && event.tipo_evento === 'EJECUCION' && !ejecuciones.some((candidate) => candidate.revierte_ejecucion_id === event.ejecucion_id) && <button type="button" onClick={() => void reverseSettlement(item, event.ejecucion_id)} className="min-h-8 rounded-md border border-line px-2.5 font-semibold text-ink-700 hover:bg-surface">Revertir</button>}</li>)}</ul></details>}
                {canEdit && <div className="ml-12 mt-2 flex flex-wrap gap-2">
                  {synthetic ? <button type="button" onClick={() => { setMutationError(null); setModal({ mode: 'movement', linkedObligation: item.obligacion?.obligacion_empresa_id }) }} disabled={isReadOnlyTour} className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold text-ink-700 hover:bg-surface">Programar obligación</button> : <>
                    {item.estado !== 'EJECUTADO' && <button type="button" onClick={() => { setMutationError(null); setModal({ mode: 'movement', movement: item }) }} className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold text-ink-700 hover:bg-surface">Corregir</button>}
                    {Number(item.monto_pendiente) > 0 && <button type="button" onClick={() => { setMutationError(null); setModal({ mode: 'settlement', movement: item }) }} className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold text-ink-700 hover:bg-surface">Registrar pago parcial o total</button>}
                    {Number(item.monto_ejecutado) === 0 && item.estado !== 'CANCELADO' && <button type="button" onClick={() => void cancelMovement(item)} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-destructive hover:bg-destructive/5">Cancelar</button>}
                  </>}
                </div>}
              </li>
            })}
          </ul>
        )}
      </section>
      {modal && <MovimientoCajaDialog
        mode={modal.mode}
        initial={modal.mode === 'movement' ? modal.movement : modal.movement}
        linkedObligation={modal.mode === 'movement' ? modal.linkedObligation : undefined}
        obligations={obligationOptions}
        saving={saving}
        error={mutationError}
        onClose={() => setModal(null)}
        onSave={saveModal}
      />}
    </section>
  )
}
