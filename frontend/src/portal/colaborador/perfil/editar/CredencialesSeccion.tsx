import { useRef, type ChangeEvent, type RefObject } from 'react'
import { FileText, BadgeCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  nombreArchivo,
  error,
  onArchivoChange,
  onQuitarArchivo,
}: {
  formulario: FormularioPerfil
  errores: Record<string, string>
  actualizar: ActualizarCampo
  headingRef: RefObject<HTMLHeadingElement>
  credencialPresente?: boolean
  nombreArchivo?: string
  error?: string
  onArchivoChange: (e: ChangeEvent<HTMLInputElement>) => void
  onQuitarArchivo: () => void
}) {
  const credencialInputRef = useRef<HTMLInputElement>(null)

  return (
    <>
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

        <fieldset disabled className="m-0 mt-4.5 min-w-0 border-0 p-0">
          <span className="text-sm font-medium text-ink-900">Archivo de credencial</span>
          <p className="mt-1 text-[12px] text-ink-500">
            {credencialPresente ? 'Cargada · acceso privado' : 'No cargada'}
          </p>
          <input
            ref={credencialInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="hidden"
            onChange={onArchivoChange}
          />
          {formulario.archivoCredencialUrl ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-lg border border-line/70 bg-surface p-3.5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-ink-900">{nombreArchivo}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm" className="min-h-10 px-3"
                onClick={() => credencialInputRef.current?.click()}
              >
                Reemplazar
              </Button>
              <Button type="button" variant="ghost" size="sm" className="min-h-10 px-3" onClick={onQuitarArchivo}>
                Quitar
              </Button>
            </div>
          ) : (
            <div className="mt-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm" className="min-h-10 px-3"
                onClick={() => credencialInputRef.current?.click()}
              >
                Cargar archivo
              </Button>
            </div>
          )}
          <p className="mt-1.5 text-[12px] text-ink-500">PDF, JPG o PNG. Máx. 10 MB.</p>
          <FieldError message={error} />
        </fieldset>
      </Card>
      <p className="-mt-3 text-[12px] text-ink-500">
        El archivo de credencial se administrará desde una sección segura del perfil.
      </p>
    </>
  )
}
