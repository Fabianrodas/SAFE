import { useState } from 'react'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/portal/components/Badge'
import { Card } from '@/portal/components/Card'
import { formatValor } from '@/portal/viz'
import { formatPeriodo } from '../formato'
import { GRUPOS, type EstadoMes, type MesImportado, type Valores } from './modelo'

export type FilaMes = { mes: MesImportado; valores: Valores; estado: EstadoMes }

const dinero = (valor: number | null) => formatValor(valor, 'MONEDA', { centavos: true })

const REGISTRO: Record<MesImportado['registro'], string | null> = {
  NINGUNO: null,
  BORRADOR: 'Tiene un borrador; se actualizará con estos valores.',
  VIGENTE: 'Ya está confirmado; si lo guardas, se crea una versión nueva.',
}

function Revision({ fila, requeridos, onEditar }: {
  fila: FilaMes
  requeridos: string[]
  onEditar: (periodo: string, codigo: string, valor: string) => void
}) {
  const { mes, valores, estado } = fila
  return (
    <div className="border-t border-line bg-surface/50 px-4 py-4">
      {(estado.motivos.length > 0 || estado.avisos.length > 0) && (
        <ul className="mb-4 flex flex-col gap-1 text-[13px] text-ink-900">
          {[...estado.motivos, ...estado.avisos].map((texto) => <li key={texto}>• {texto}.</li>)}
        </ul>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {GRUPOS.map((grupo) => (
          <fieldset key={grupo.titulo} className="min-w-0">
            <legend className="text-[13px] font-semibold text-ink-900">{grupo.titulo}</legend>
            <div className="mt-2 flex flex-col gap-2.5">
              {grupo.rubros.filter((rubro) => requeridos.includes(rubro.codigo)).map((rubro) => {
                const id = `${mes.periodo}-${rubro.codigo}`
                const falta = estado.faltantes.includes(rubro.codigo)
                return (
                  <div key={rubro.codigo} className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-2">
                    <Label htmlFor={id} className="text-[12.5px] font-medium">{rubro.nombre}</Label>
                    <Input
                      id={id}
                      type="number"
                      step="0.01"
                      value={valores[rubro.codigo] ?? ''}
                      aria-invalid={falta}
                      placeholder={falta ? 'Falta' : undefined}
                      onChange={(e) => onEditar(mes.periodo, rubro.codigo, e.target.value)}
                      className={`h-9 text-right ${falta ? 'border-amber-brand' : ''}`}
                    />
                  </div>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>
    </div>
  )
}

export function MesesImportados({ filas, requeridos, elegidos, onElegir, onEditar }: {
  filas: FilaMes[]
  requeridos: string[]
  elegidos: Set<string>
  onElegir: (periodo: string, elegido: boolean) => void
  onEditar: (periodo: string, codigo: string, valor: string) => void
}) {
  const [abierto, setAbierto] = useState<string | null>(filas.length === 1 ? filas[0]!.mes.periodo : null)
  return (
    <Card as="section" aria-labelledby="meses-titulo" className="overflow-hidden p-0">
      <div className="px-4 pb-3 pt-4">
        <h2 id="meses-titulo" className="text-[16px] font-semibold text-ink-900">Revisa cada mes</h2>
        <p className="mt-1 text-[13px] text-ink-700">Marca los meses que quieres guardar. Abre uno para ver o corregir sus valores.</p>
      </div>
      <ul className="border-t border-line">
        {filas.map((fila) => {
          const { mes, estado } = fila
          const nombre = formatPeriodo(mes.periodo)
          const visible = abierto === mes.periodo
          return (
            <li key={mes.periodo} className="border-b border-line last:border-b-0">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <input
                  type="checkbox"
                  aria-label={`Guardar ${nombre}`}
                  checked={elegidos.has(mes.periodo)}
                  disabled={estado.bloqueado}
                  onChange={(e) => onElegir(mes.periodo, e.target.checked)}
                  className="size-4.5 accent-navy-600"
                />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-ink-900">{nombre}</p>
                  <Badge className={`mt-1 inline-flex items-center gap-1 ${estado.listo ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand' : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'}`}>
                    {estado.listo ? <CircleCheck className="size-3.5" aria-hidden="true" /> : <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />}
                    {estado.listo ? 'Listo' : estado.motivos[0]}
                  </Badge>
                  {REGISTRO[mes.registro] && <p className="mt-1 text-[12px] text-ink-500">{REGISTRO[mes.registro]}</p>}
                </div>
                <p className="hidden text-[12.5px] text-ink-500 md:block">
                  Diferencia del balance
                  <span className="num block text-[13.5px] font-semibold text-ink-900">{dinero(estado.diferencia)}</span>
                </p>
                <p className="hidden text-[12.5px] text-ink-500 md:block">
                  Utilidad neta
                  <span className="num block text-[13.5px] font-semibold text-ink-900">{dinero(estado.utilidad)}</span>
                </p>
                <button
                  type="button"
                  aria-expanded={visible}
                  aria-label={`${visible ? 'Cerrar' : 'Revisar'} ${nombre}`}
                  onClick={() => setAbierto(visible ? null : mes.periodo)}
                  className="min-h-10 rounded-lg border border-line bg-card px-3 text-[13px] font-semibold text-ink-700 hover:bg-surface"
                >
                  {visible ? 'Cerrar' : 'Revisar'}
                </button>
              </div>
              {visible && <Revision fila={fila} requeridos={requeridos} onEditar={onEditar} />}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
