import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog } from '@/components/ui/dialog'

const TEXTO_CONFIRMACION = 'ELIMINAR'
const MOTIVO_MAXIMO = 500

export function EliminarCuentaModal({
  abierto,
  onCerrar,
  onConfirmar,
}: {
  abierto: boolean
  onCerrar: () => void
  onConfirmar: (motivo: string) => Promise<void>
}) {
  const [texto, setTexto] = useState('')
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  if (!abierto) return null

  const confirmado = texto === TEXTO_CONFIRMACION

  const cerrar = () => {
    if (enviando) return
    setTexto('')
    setMotivo('')
    setError('')
    onCerrar()
  }

  const handleConfirmar = async () => {
    if (!confirmado || enviando) return
    setEnviando(true)
    setError('')
    try {
      await onConfirmar(motivo)
      setTexto('')
      setMotivo('')
      onCerrar()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos enviar la solicitud. Intenta nuevamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={cerrar} title="Solicitar eliminación de cuenta" className="max-w-[460px] text-left">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        Enviaremos tu solicitud al equipo SAFE para revisarla. Tu cuenta seguirá activa mientras tanto y
        podrás cancelar la solicitud desde esta pantalla. Si se aprueba, la cuenta se desactivará; parte
        del historial puede conservarse cuando la ley lo exija. Escribe <strong>ELIMINAR</strong> para
        confirmar.
      </p>
      <div className="mt-4">
        <Label htmlFor="eliminar-motivo">Motivo (opcional)</Label>
        <Textarea
          id="eliminar-motivo"
          value={motivo}
          maxLength={MOTIVO_MAXIMO}
          onChange={(e) => setMotivo(e.target.value)}
          className="mt-1.5"
        />
      </div>
      <div className="mt-4">
        <Label htmlFor="eliminar-texto">Escribe ELIMINAR</Label>
        <Input
          id="eliminar-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="ELIMINAR"
          className="mt-1.5"
        />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-start gap-2.5">
        <Button variant="outline" onClick={cerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button variant="destructive" disabled={!confirmado || enviando} onClick={() => void handleConfirmar()}>
          {enviando ? 'Enviando…' : 'Enviar solicitud'}
        </Button>
      </div>
    </Dialog>
  )
}
