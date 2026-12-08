import { useState } from 'react'
import { getAccountExport } from '@/api/public'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { descargarArchivo } from './descargarArchivo'
import { hoyEcuador } from '@/lib/fecha-ecuador'

/** Exportación JSON de los datos personales y de perfil de la cuenta (PROD-13). */
export function AccountDataExport({ deshabilitado = false }: { deshabilitado?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)

  async function download() {
    if (busy || deshabilitado) return
    setBusy(true)
    setFeedback(null)
    try {
      const blob = await getAccountExport()
      descargarArchivo(blob, `safe-cuenta-${hoyEcuador()}.json`)
      setFeedback({ message: 'La descarga comenzó.', error: false })
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'No pudimos crear la exportación. Intenta nuevamente.',
        error: true,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5 md:items-end">
      <Button variant="outline" disabled={busy || deshabilitado} onClick={() => void download()}>
        <Download aria-hidden="true" />
        {busy ? 'Preparando…' : 'Exportar mis datos'}
      </Button>
      {feedback && (
        <p role={feedback.error ? 'alert' : 'status'} className={`text-xs ${feedback.error ? 'text-red-700' : 'text-ink-700'}`}>
          {feedback.message}
        </p>
      )}
    </div>
  )
}
