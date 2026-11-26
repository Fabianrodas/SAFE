import { UserRound } from 'lucide-react'
import type { RefObject } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card } from '@/portal/components/Card'
import { FieldError } from '@/portal/components/FieldError'
import { CIUDADES_ECUADOR, PAISES, type ActualizarCampo, type FormularioPerfil } from './formulario'

export function InformacionPersonalSeccion({
  formulario,
  errores,
  actualizar,
  headingRef,
}: {
  formulario: FormularioPerfil
  errores: Record<string, string>
  actualizar: ActualizarCampo
  headingRef: RefObject<HTMLHeadingElement>
}) {
  return (
    <Card as="section" padding="lg">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-[16px] font-semibold text-ink-900 outline-none"
      >
        <UserRound className="size-4.5 text-ink-500" aria-hidden="true" />
        Información personal
      </h2>
      <div className="mt-3.5 grid grid-cols-1 gap-4.5 sm:grid-cols-3">
        <div>
          <Label htmlFor="perfil-nombres">Nombres</Label>
          <Input
            id="perfil-nombres"
            value={formulario.nombres}
            onChange={(e) => actualizar('nombres', e.target.value)}
            className="mt-1.5"
            aria-invalid={Boolean(errores.nombres)}
          />
          <FieldError message={errores.nombres} />
        </div>
        <div>
          <Label htmlFor="perfil-apellidos">Apellidos</Label>
          <Input
            id="perfil-apellidos"
            value={formulario.apellidos}
            onChange={(e) => actualizar('apellidos', e.target.value)}
            className="mt-1.5"
            aria-invalid={Boolean(errores.apellidos)}
          />
          <FieldError message={errores.apellidos} />
        </div>
        <div>
          <Label htmlFor="perfil-correo">Correo electrónico</Label>
          <Input
            id="perfil-correo"
            type="email"
            value={formulario.correo}
            disabled
            className="mt-1.5"
            aria-invalid={Boolean(errores.correo)}
          />
          <p className="mt-1 text-[12px] text-ink-500">
            Para cambiar tu correo, usa la configuración de cuenta.
          </p>
        </div>
        <div>
          <Label htmlFor="perfil-telefono">Teléfono</Label>
          <Input
            id="perfil-telefono"
            value={formulario.telefono}
            maxLength={30}
            onChange={(e) => actualizar('telefono', e.target.value)}
            className="mt-1.5"
            aria-invalid={Boolean(errores.telefono)}
          />
          <FieldError message={errores.telefono} />
        </div>
        <div>
          <Label htmlFor="perfil-pais">País</Label>
          <Select value={formulario.pais} onValueChange={(v) => actualizar('pais', v)}>
            <SelectTrigger id="perfil-pais" className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAISES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="perfil-ciudad">Ciudad</Label>
          <Select value={formulario.ciudad} onValueChange={(v) => actualizar('ciudad', v)}>
            <SelectTrigger id="perfil-ciudad" className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CIUDADES_ECUADOR.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </Card>
  )
}
