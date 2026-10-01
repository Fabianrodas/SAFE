import { useState } from 'react'
import { getCompanyExport, type CompanyExportKind } from '@/api/public'
import { Button } from '@/components/ui/button'
import { usePortalData } from '@/portal/PortalDataContext'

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
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `safe-${kind}-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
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
    <div className="mt-3.5 flex flex-wrap items-end gap-2.5">
      <label className="flex min-w-48 flex-col gap-1 text-[12px] font-semibold text-ink-700">
        <span>Tipo de datos</span>
        <select
          aria-label="Tipo de datos"
          value={kind}
          disabled={blocked}
          onChange={(event) => setKind(event.target.value as CompanyExportKind)}
          className="min-h-10 rounded-md border border-line bg-white px-3 text-sm font-normal text-ink-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {EXPORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      <Button variant="outline" onClick={() => void download()} disabled={blocked}>
        {busy ? 'Preparando archivo…' : 'Descargar JSON'}
      </Button>
      {companyContextUnavailable && !isReadOnlyTour && (
        <p className="basis-full text-xs text-ink-500">Selecciona una empresa propia para exportar sus datos.</p>
      )}
      {isReadOnlyTour && (
        <p className="basis-full text-xs text-ink-500">Los datos de Tour son de referencia y no se exportan.</p>
      )}
      {feedback && (
        <p className="basis-full text-xs text-ink-700" role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}
    </div>
  )
}
