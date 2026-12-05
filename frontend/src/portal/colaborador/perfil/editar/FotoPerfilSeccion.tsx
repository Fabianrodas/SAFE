import { Camera, Info } from 'lucide-react'
import { Card } from '@/portal/components/Card'

export function FotoPerfilSeccion({
  fotoPerfilUrl,
  iniciales,
}: {
  fotoPerfilUrl?: string
  iniciales: string
}) {
  return (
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
          <p className="text-sm font-medium text-ink-900">
            {fotoPerfilUrl ? 'Foto de perfil disponible' : 'Se muestran tus iniciales'}
          </p>
          <p className="mt-1.5 text-[12px] text-ink-500">
            La gestión segura de imágenes aún no está habilitada. Si enviaste una foto en tu postulación, SAFE la conserva de forma privada y no la publica automáticamente.
          </p>
        </div>
      </div>
      <p className="mt-3.5 flex items-start gap-2 rounded-lg bg-surface px-3 py-2 text-[12.5px] text-ink-700">
        <Info className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden="true" />
        Puedes continuar usando el perfil mientras la vista previa y el reemplazo de fotos no están disponibles.
      </p>
    </Card>
  )
}
