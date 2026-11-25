import type { RegistroFinanciero } from '@/portal/types'
import { formatValor } from '@/portal/viz'
import { PASOS_CAMPOS } from './wizard-steps'

type Paso = keyof typeof PASOS_CAMPOS
const CONTEOS = new Set(['numeroEmpleadosPeriodo', 'unidadesVendidas'])

/**
 * Un bloque del estado financiero en formato de estado contable: filas densas,
 * barra de participación sobre el total del bloque y los conceptos en cero resumidos en una línea.
 */
export function BloqueEstado({ titulo, pasos, registro, total = true }: { titulo: string; pasos: Paso[]; registro: RegistroFinanciero; total?: boolean }) {
  const campos = pasos.flatMap((p) => PASOS_CAMPOS[p]).map((c) => ({ ...c, valor: registro[c.key] as number }))
  const conValor = campos.filter((c) => c.valor !== 0)
  const enCero = campos.length - conValor.length
  const monetarios = conValor.filter((c) => !CONTEOS.has(c.key))
  const suma = monetarios.reduce((s, c) => s + Math.abs(c.valor), 0)
  return (
    <section aria-label={titulo} className="flex flex-col rounded-xl border border-line bg-card">
      <header className="flex items-baseline justify-between gap-3 border-b border-line/70 px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink-900">{titulo}</h2>
        {total && monetarios.length > 0 && (
          <span className="num text-[14px] font-semibold text-ink-900">{formatValor(monetarios.reduce((s, c) => s + c.valor, 0), 'MONEDA')}</span>
        )}
      </header>
      <ul className="flex flex-col px-4 py-1.5">
        {conValor.map((c) => {
          const conteo = CONTEOS.has(c.key)
          const parte = !conteo && suma > 0 ? Math.abs(c.valor) / suma : null
          return (
            <li key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1.5">
              <span className="truncate text-[13px] text-ink-700">{c.label}</span>
              <span className="num text-right text-[13px] font-semibold text-ink-900">
                {conteo ? formatValor(c.valor, 'NUMERO') : formatValor(c.valor, 'MONEDA')}
              </span>
              {parte !== null && conValor.length > 1 && (
                <span className="col-span-2 mt-1 h-1 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                  <span className="block h-full rounded-full bg-navy-500/60" style={{ width: `${Math.max(2, parte * 100)}%` }} />
                </span>
              )}
            </li>
          )
        })}
        {conValor.length === 0 && <li className="py-2 text-[13px] text-ink-500">Sin valores registrados.</li>}
      </ul>
      {enCero > 0 && conValor.length > 0 && (
        <p className="mt-auto border-t border-line/70 px-4 py-2 text-[12px] text-ink-500">
          {enCero} {enCero === 1 ? 'concepto' : 'conceptos'} en $0: {campos.filter((c) => c.valor === 0).map((c) => c.label.toLowerCase()).join(', ')}.
        </p>
      )}
    </section>
  )
}
