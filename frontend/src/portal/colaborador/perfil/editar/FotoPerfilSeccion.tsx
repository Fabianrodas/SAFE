import { Camera, Info } from 'lucide-react'
import { useRef, type ChangeEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/portal/components/Card'
import { FieldError } from '@/portal/components/FieldError'

export function FotoPerfilSeccion({
  fotoPerfilUrl,
  iniciales,
  error,
  onChange,
}: {
  fotoPerfilUrl?: string
  iniciales: string
  error?: string
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
}) {
  const fotoInputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <fieldset disabled className="m-0 min-w-0 border-0 p-0">
      <Card as="section" padding="lg">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink-900"><Camera className="size-4.5 text-ink-500" aria-hidden="true" />Foto de perfil</h2>
        <div className="mt-3.5 flex flex-wrap items-center gap-4">
          <span
            aria-hidden="true"
            className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-linear-to-br from-emerald-brand to-emerald-deep font-display text-[24px] font-bold text-white"
          >
            {fotoPerfilUrl ? (
              <img src={fotoPerfilUrl} alt="" className="h-24 w-24 rounded-full object-cover" />
            ) : (
              iniciales
            )}
          </span>
          <div>
            <input
              ref={fotoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={onChange}
            />
            <Button type="button" variant="outline" onClick={() => fotoInputRef.current?.click()}>
              {fotoPerfilUrl ? 'Cambiar foto' : 'Subir foto'}
            </Button>
            <p className="mt-1.5 text-[12px] text-ink-500">JPG, PNG o WEBP. Máx. 5 MB.</p>
            <FieldError message={error} />
          </div>
        </div>
        <p className="mt-3.5 flex items-start gap-2 rounded-lg bg-surface px-3 py-2 text-[12.5px] text-ink-700">
          <Info className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden="true" />
          La edición de la foto se habilitará aquí próximamente.
        </p>
      </Card>
      </fieldset>
    </>
  )
}
