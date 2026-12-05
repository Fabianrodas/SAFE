import { FileText, Info } from 'lucide-react'
import { Card } from '@/portal/components/Card'

export function CvSeccion({ presente }: { presente: boolean }) {
  return (
    <Card as="section" padding="lg">
      <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink-900"><FileText className="size-4.5 text-ink-500" aria-hidden="true" />Hoja de vida (CV)</h2>
      <div className="mt-3.5 flex flex-wrap items-center gap-3 rounded-lg border border-line/70 bg-surface p-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-ink-900">
            {presente ? 'Hoja de vida recibida en tu postulación' : 'No registras una hoja de vida'}
          </p>
          <p className="text-[12px] text-ink-500">
            {presente ? 'El documento se conserva de forma privada.' : 'Puedes seguir editando el resto de tu perfil.'}
          </p>
        </div>
      </div>
      <p className="mt-3 flex items-start gap-2 rounded-lg bg-surface px-3 py-2 text-[12.5px] text-ink-700">
        <Info className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden="true" />
        La descarga y el reemplazo del CV desde SAFE todavía no están habilitados. El archivo aprobado se conserva y no se sustituye al guardar otros datos del perfil.
      </p>
    </Card>
  )
}
