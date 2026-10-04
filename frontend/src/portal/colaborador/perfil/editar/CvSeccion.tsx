import { useRef, type ChangeEvent } from 'react'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/portal/components/Card'
import { FieldError } from '@/portal/components/FieldError'

export function CvSeccion({
  error,
  onChange,
}: {
  error?: string
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
}) {
  const cvInputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <fieldset disabled className="m-0 min-w-0 border-0 p-0">
      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold text-ink-900">Hoja de vida (CV)</h2>
        <div className="mt-3.5 flex flex-wrap items-center gap-3 rounded-lg border border-line/70 bg-surface p-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold text-ink-900">
              Archivo privado asociado a tu postulación
            </p>
            <p className="text-[12px] text-ink-500">El archivo se gestiona de forma segura.</p>
          </div>
          <input
            ref={cvInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={onChange}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => cvInputRef.current?.click()}>
            Reemplazar
          </Button>
        </div>
        <p className="mt-1.5 text-[12px] text-ink-500">Solo PDF. Máx. 10 MB. No puede quedar vacío.</p>
        <FieldError message={error} />
      </Card>
      </fieldset>
      <p className="-mt-3 text-[12px] text-ink-500">
        Los archivos del perfil no se pueden reemplazar desde esta pantalla todavía.
      </p>
    </>
  )
}
