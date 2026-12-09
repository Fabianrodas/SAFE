import { useState, type FormEvent } from 'react'
import type { CashMovementItem, CashMovementWrite, CashSettlementWrite } from '@/api/public'
import { hoyEcuador } from '@/lib/fecha-ecuador'

type LinkedObligation = { id: string; label: string }

export function MovimientoCajaDialog({
  mode,
  initial,
  linkedObligation,
  obligations,
  saving,
  error,
  onClose,
  onSave,
}: {
  mode: 'movement' | 'settlement'
  initial?: CashMovementItem
  linkedObligation?: string
  obligations: LinkedObligation[]
  saving: boolean
  error: string | null
  onClose: () => void
  onSave: (payload: CashMovementWrite | CashSettlementWrite) => void
}) {
  const [tipo, setTipo] = useState<'COBRO' | 'PAGO'>(initial?.tipo ?? 'COBRO')
  const [concepto, setConcepto] = useState(initial?.concepto ?? '')
  const [monto, setMonto] = useState(mode === 'settlement' ? initial?.monto_pendiente ?? '' : initial?.monto ?? '')
  const [fecha, setFecha] = useState(mode === 'settlement' ? hoyEcuador() : initial?.fecha_prevista ?? '')
  const [obligationId, setObligationId] = useState(linkedObligation ?? initial?.obligacion?.obligacion_empresa_id ?? '')
  const editing = mode === 'movement' && initial?.revision !== null && initial?.revision !== undefined

  const hasExecutionHistory = Boolean(initial?.ejecuciones?.length)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mode === 'settlement') {
      onSave({ monto: monto.trim(), fecha_efectiva: fecha })
      return
    }
    onSave({
      tipo,
      concepto: concepto.trim(),
      monto: monto.trim(),
      moneda: 'USD',
      fecha_prevista: fecha,
      obligacion_empresa_id: obligationId || null,
    })
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-ink-950/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="cash-dialog-title" className="w-full max-w-lg rounded-2xl border border-line bg-card p-5 shadow-2xl sm:p-6">
        <header className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 id="cash-dialog-title" className="font-display text-xl font-bold text-ink-900">
              {mode === 'settlement' ? 'Registrar un cobro o pago' : editing ? 'Corregir movimiento' : linkedObligation ? 'Programar obligación' : 'Nuevo movimiento'}
            </h2>
            <p className="mt-1 text-sm text-ink-600">{mode === 'settlement' ? 'Registra solo el importe que ya entró o salió.' : 'La proyección no cambia el saldo real hasta registrar una ejecución.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar diálogo" className="rounded-md px-2 py-1 text-ink-500 hover:bg-surface">✕</button>
        </header>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {mode === 'movement' ? (
            <>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-800">
                Dirección
                <select value={tipo} disabled={hasExecutionHistory} aria-describedby={hasExecutionHistory ? 'cash-direction-help' : undefined} onChange={(event) => setTipo(event.target.value as 'COBRO' | 'PAGO')} className="min-h-11 rounded-lg border border-line bg-background px-3">
                  <option value="COBRO">Cobro · entrada</option><option value="PAGO">Pago · salida</option>
                </select>
                {hasExecutionHistory ? <span id="cash-direction-help" className="font-normal text-ink-500">La dirección se conserva porque este movimiento ya tiene ejecuciones registradas.</span> : null}
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-800">
                Concepto
                <input required maxLength={180} value={concepto} onChange={(event) => setConcepto(event.target.value)} className="min-h-11 rounded-lg border border-line bg-background px-3" placeholder="Ej. Factura por cobrar" />
              </label>
            </>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-800">
              Monto USD
              <input required inputMode="decimal" type="number" min="0.01" step="0.01" value={monto} onChange={(event) => setMonto(event.target.value)} className="min-h-11 rounded-lg border border-line bg-background px-3" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-800">
              {mode === 'settlement' ? 'Fecha efectiva' : 'Fecha prevista'}
              <input required type="date" value={fecha} onChange={(event) => setFecha(event.target.value)} className="min-h-11 rounded-lg border border-line bg-background px-3" />
            </label>
          </div>
          {mode === 'movement' && obligations.length > 0 ? (
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-800">
              Vincular obligación tributaria <span className="font-normal text-ink-500">Así se evita contarla dos veces.</span>
              <select value={obligationId} onChange={(event) => setObligationId(event.target.value)} className="min-h-11 rounded-lg border border-line bg-background px-3">
                <option value="">Sin vínculo</option>
                {obligations.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
          ) : null}
          {error ? <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <footer className="mt-1 flex flex-col-reverse justify-end gap-2 border-t border-line pt-4 sm:flex-row">
            <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold text-ink-700 hover:bg-surface">Cancelar</button>
            <button disabled={saving} type="submit" className="min-h-11 rounded-lg bg-navy-600 px-4 text-sm font-semibold text-white hover:bg-navy-700 disabled:opacity-50">{saving ? 'Guardando…' : mode === 'settlement' ? 'Registrar ejecución' : editing ? 'Guardar corrección' : 'Programar movimiento'}</button>
          </footer>
        </form>
      </section>
    </div>
  )
}
