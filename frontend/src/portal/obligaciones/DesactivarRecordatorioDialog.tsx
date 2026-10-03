import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

export function DesactivarRecordatorioDialog({
  abierto,
  onCerrar,
  onConfirmar,
}: {
  abierto: boolean
  onCerrar: () => void
  onConfirmar: () => void | Promise<void>
}) {
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!abierto) return null

  const confirmar = async () => {
    if (guardando) return
    setGuardando(true)
    setError(null)
    try {
      await onConfirmar()
      onCerrar()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos desactivar el recordatorio.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} title="Desactivar recordatorio" className="max-w-[400px]">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        Dejarás de recibir avisos antes del vencimiento de esta obligación. ¿Deseas continuar?
      </p>
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={onCerrar}>
          Volver
        </Button>
        <Button className="bg-destructive text-white hover:bg-destructive/90" onClick={() => void confirmar()} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Desactivar'}
        </Button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </Dialog>
  )
}
