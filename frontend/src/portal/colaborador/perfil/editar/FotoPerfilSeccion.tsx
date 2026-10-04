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
        <h2 className="text-[16px] font-semibold text-ink-900">Foto de perfil</h2>
        <div className="mt-3.5 flex flex-wrap items-center gap-4">
          <span
            aria-hidden="true"
            className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-full bg-navy-100 font-display text-[22px] font-bold text-navy-700"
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
      </Card>
      </fieldset>
      <p className="-mt-3 text-[12px] text-ink-500">La edición de la foto se habilitará aquí próximamente.</p>
    </>
  )
}
