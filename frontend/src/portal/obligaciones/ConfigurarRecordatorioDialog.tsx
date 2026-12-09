import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog } from '@/components/ui/dialog'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_OBLIGACIONES } from './ayudas-campos'

const OPCIONES_ANTICIPACION = [1, 3, 5, 7, 15, 30]

type RecordatorioProps = {
  abierto: boolean
  valorInicial?: number
  maxDays: number
  recordatorioActivo: boolean
  onCerrar: () => void
  onGuardar: (dias: number) => void | Promise<void>
}

export function ConfigurarRecordatorioDialog({ abierto, valorInicial, maxDays, ...props }: RecordatorioProps) {
  if (!abierto) return null
  const maximo = Math.max(0, Math.min(90, maxDays))
  return <RecordatorioForm key={`${valorInicial}:${maximo}`} valorInicial={valorInicial} maximo={maximo} {...props} />
}

function RecordatorioForm({
  valorInicial, maximo, recordatorioActivo, onCerrar, onGuardar,
}: Omit<RecordatorioProps, 'abierto' | 'maxDays'> & { maximo: number }) {
  const [dias, setDias] = useState(() => Math.max(1, Math.min(valorInicial ?? 7, maximo)))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirmar = async () => {
    if (!Number.isFinite(dias) || dias < 1 || dias > maximo || guardando) return
    setGuardando(true)
    setError(null)
    try {
      await onGuardar(dias)
      onCerrar()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar el recordatorio.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onClose={onCerrar} title="Configurar recordatorio" className="max-w-[420px]">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        Elige con cuántos días de anticipación al vencimiento quieres que te avisemos. Con la fecha actual, puedes programarlo con hasta {maximo} {maximo === 1 ? 'día' : 'días'}.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {OPCIONES_ANTICIPACION.filter((opcion) => opcion <= maximo).map((opcion) => (
          <button
            key={opcion}
            type="button"
            onClick={() => setDias(opcion)}
            aria-pressed={dias === opcion}
            className={`min-h-9 rounded-lg border px-3 text-[12.5px] font-semibold ${
              dias === opcion
                ? 'border-navy-600 bg-navy-600 text-white'
                : 'border-line bg-card text-ink-700'
            }`}
          >
            {opcion} {opcion === 1 ? 'día' : 'días'}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <div className="flex items-center gap-1.5">
          <Label htmlFor="recordatorio-dias-custom">O ingresa un número de días personalizado</Label>
          <AyudaInfo tema="Días de anticipación" texto={AYUDA_OBLIGACIONES.recordatorio} />
        </div>
        <Input
          id="recordatorio-dias-custom"
          type="number"
          min={1}
          max={maximo}
          value={dias}
          onChange={(e) => setDias(Number(e.target.value))}
          className="mt-1.5"
        />
      </div>

      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button onClick={() => void confirmar()} disabled={maximo < 1 || !Number.isFinite(dias) || dias < 1 || dias > maximo || guardando}>
          {guardando ? 'Guardando…' : recordatorioActivo ? 'Guardar cambios' : 'Activar recordatorio'}
        </Button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </Dialog>
  )
}
