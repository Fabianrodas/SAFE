import type { RefObject } from 'react'
import { FileText, BadgeCheck, Info } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/portal/components/Card'
import { FieldError } from '@/portal/components/FieldError'
import type { ActualizarCampo, FormularioPerfil } from './formulario'

export function CredencialesSeccion({
  formulario,
  errores,
  actualizar,
  headingRef,
  credencialPresente,
}: {
  formulario: FormularioPerfil
  errores: Record<string, string>
  actualizar: ActualizarCampo
  headingRef: RefObject<HTMLHeadingElement>
  credencialPresente: boolean
}) {
  return (
    <Card as="section" padding="lg">
      <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-[16px] font-semibold text-ink-900"><BadgeCheck className="size-4.5 text-ink-500" aria-hidden="true" />Credenciales</h2>
      <p className="mt-2 text-[12px] text-ink-500">Datos privados declarados. No acreditan una habilitación verificada.</p>
      <div className="mt-3.5 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
        <div>
          <Label htmlFor="perfil-num-licencia">Número de licencia</Label>
          <Input
            id="perfil-num-licencia"
            maxLength={100}
            value={formulario.numeroLicencia ?? ''}
            onChange={(e) => actualizar('numeroLicencia', e.target.value || undefined)}
            className="mt-1.5"
            placeholder="Opcional"
          />
          <FieldError message={errores.numeroLicencia} />
        </div>
        <div>
          <Label htmlFor="perfil-entidad-emisora">Entidad emisora</Label>
          <Input
            id="perfil-entidad-emisora"
            maxLength={180}
            value={formulario.entidadEmisora ?? ''}
            onChange={(e) => actualizar('entidadEmisora', e.target.value || undefined)}
            className="mt-1.5"
            placeholder="Opcional"
          />
          <FieldError message={errores.entidadEmisora} />
        </div>
      </div>

      <div className="mt-4.5 rounded-lg border border-line/70 bg-surface p-3.5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[13.5px] font-semibold text-ink-900">Archivo de credencial</p>
            <p className="text-[12px] text-ink-500">
              {credencialPresente ? 'Recibido en tu postulación · se conserva privado' : 'No registras un archivo de credencial'}
            </p>
          </div>
        </div>
      </div>
      <p className="mt-3 flex items-start gap-2 rounded-lg bg-surface px-3 py-2 text-[12.5px] text-ink-700">
        <Info className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden="true" />
        La descarga y el reemplazo seguro todavía no están habilitados. Guardar tus datos no elimina ni sustituye la credencial aprobada.
      </p>
    </Card>
  )
}
