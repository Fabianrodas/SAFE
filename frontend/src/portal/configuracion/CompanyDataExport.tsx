import { useState } from 'react'
import { getCompanyExport, type CompanyExportKind } from '@/api/public'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePortalData } from '@/portal/PortalDataContext'
import { descargarArchivo } from './descargarArchivo'
import { hoyEcuador } from '@/lib/fecha-ecuador'

const EXPORT_OPTIONS: { value: CompanyExportKind; label: string }[] = [
  { value: 'financial', label: 'Finanzas' },
  { value: 'diagnostic', label: 'Diagnóstico' },
  { value: 'simulation', label: 'Simulaciones' },
]

export function CompanyDataExport() {
  const {
    empresaActiva,
    isReadOnlyTour,
    companyContextLoading,
    companyContextUnavailable,
  } = usePortalData()
  const [kind, setKind] = useState<CompanyExportKind>('financial')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)
  const blocked = busy || companyContextLoading || companyContextUnavailable || isReadOnlyTour

  async function download() {
    if (blocked) return
    setBusy(true)
    setFeedback(null)
    try {
      const blob = await getCompanyExport(empresaActiva.id, kind)
      descargarArchivo(blob, `safe-${kind}-${hoyEcuador()}.json`)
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
    <div className="flex flex-col gap-2 md:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Tipo de datos" className="inline-flex rounded-lg bg-surface p-0.5">
          {EXPORT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={kind === option.value}
              disabled={blocked}
              onClick={() => setKind(option.value)}
              className={`min-h-8 rounded-md px-3 text-[13px] font-medium transition-colors duration-[var(--dur-fast)] disabled:opacity-60 ${kind === option.value ? 'bg-card text-ink-900 shadow-[var(--shadow-card)]' : 'text-ink-500 hover:text-ink-900'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={() => void download()} disabled={blocked}>
          <Download aria-hidden="true" />
          {busy ? 'Preparando archivo…' : 'Descargar'}
        </Button>
      </div>
      {companyContextUnavailable && !isReadOnlyTour && (
        <p className="text-xs text-ink-500">Selecciona una empresa propia para descargar sus datos.</p>
      )}
      {isReadOnlyTour && (
        <p className="text-xs text-ink-500">Los datos de demostración no se pueden descargar.</p>
      )}
      {feedback && (
        <p className="text-xs text-ink-700" role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}
    </div>
  )
}
