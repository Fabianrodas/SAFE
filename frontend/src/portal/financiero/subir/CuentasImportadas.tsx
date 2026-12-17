import { useState } from 'react'
import { Card } from '@/portal/components/Card'
import { formatValor } from '@/portal/viz'
import { GRUPOS, nombreRubro, OMITIR, type CuentaImportada } from './modelo'

function SelectorRubro({ cuenta, onAsignar }: { cuenta: CuentaImportada; onAsignar: (clave: string, concepto: string) => void }) {
  return (
    <select
      aria-label={`Rubro de ${cuenta.nombre}`}
      value={cuenta.concepto ?? ''}
      onChange={(e) => onAsignar(cuenta.clave, e.target.value)}
      className={`min-h-10 w-full rounded-md border bg-card px-2.5 text-[13px] text-ink-900 ${cuenta.concepto ? 'border-line' : 'border-amber-brand'}`}
    >
      {!cuenta.concepto && <option value="" disabled>Elige un rubro</option>}
      {GRUPOS.map((grupo) => (
        <optgroup key={grupo.titulo} label={grupo.titulo}>
          {grupo.rubros.map((rubro) => <option key={rubro.codigo} value={rubro.codigo}>{rubro.nombre}</option>)}
        </optgroup>
      ))}
      <option value={OMITIR}>No incluir esta cuenta</option>
    </select>
  )
}

function Lista({ cuentas, onAsignar }: { cuentas: CuentaImportada[]; onAsignar: (clave: string, concepto: string) => void }) {
  return (
    <ul className="divide-y divide-line/70">
      {cuentas.map((cuenta) => (
        <li key={cuenta.clave} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto_240px]">
          <p className="min-w-0 text-[13.5px] text-ink-900">
            {cuenta.codigo && <span className="num mr-2 text-ink-500">{cuenta.codigo}</span>}
            <span className="break-words font-medium">{cuenta.nombre}</span>
            {!cuenta.concepto && cuenta.sugerencia && (
              <button
                type="button"
                onClick={() => onAsignar(cuenta.clave, cuenta.sugerencia!)}
                className="mt-0.5 block text-left text-[12.5px] font-semibold text-navy-600 underline"
              >
                Usar {nombreRubro(cuenta.sugerencia)}
              </button>
            )}
          </p>
          <span className="num text-[13px] text-ink-700 sm:text-right">{formatValor(Number(cuenta.valor), 'MONEDA', { centavos: true })}</span>
          <SelectorRubro cuenta={cuenta} onAsignar={onAsignar} />
        </li>
      ))}
    </ul>
  )
}

/** Primero lo que necesita una decisión; lo reconocido queda a un clic por si hay que corregirlo. */
export function CuentasImportadas({ cuentas, onAsignar }: {
  cuentas: CuentaImportada[]
  onAsignar: (clave: string, concepto: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const pendientes = cuentas.filter((cuenta) => cuenta.concepto === null)
  const reconocidas = cuentas.filter((cuenta) => cuenta.concepto !== null)
  return (
    <Card as="section" padding="lg" aria-labelledby="cuentas-titulo">
      <h2 id="cuentas-titulo" className="text-[16px] font-semibold text-ink-900">
        {pendientes.length > 0 ? `Cuentas por asignar (${pendientes.length})` : 'Cuentas del archivo'}
      </h2>
      {pendientes.length > 0 ? (
        <>
          <p className="mt-1 text-[13px] text-ink-700">No reconocimos estas cuentas. Elige su rubro una vez; SAFE lo recordará para tu empresa.</p>
          <div className="mt-2"><Lista cuentas={pendientes} onAsignar={onAsignar} /></div>
        </>
      ) : (
        <p className="mt-1 text-[13px] text-ink-700">Todas las cuentas tienen un rubro.</p>
      )}
      {reconocidas.length > 0 && (
        <details className="mt-3" onToggle={(e) => setAbierto(e.currentTarget.open)}>
          <summary className="min-h-10 cursor-pointer py-2 text-[13px] font-semibold text-navy-600">
            {reconocidas.length === 1 ? 'Ver 1 cuenta reconocida' : `Ver ${reconocidas.length} cuentas reconocidas`}
          </summary>
          {abierto && <Lista cuentas={reconocidas} onAsignar={onAsignar} />}
        </details>
      )}
    </Card>
  )
}
