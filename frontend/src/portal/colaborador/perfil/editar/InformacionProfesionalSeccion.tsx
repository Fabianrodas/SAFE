import { Briefcase } from 'lucide-react'
import type { RefObject } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card } from '@/portal/components/Card'
import { FieldError } from '@/portal/components/FieldError'
import { formatModalidadEtiqueta } from '@/portal/colaborador/formato'
import type { ModalidadAtencion } from '@/portal/types'
import {
  CIUDADES_ECUADOR,
  MODALIDADES,
  PAISES,
  ZONAS_HORARIAS,
  type ActualizarCampo,
  type FormularioPerfil,
} from './formulario'

export function InformacionProfesionalSeccion({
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
        <Briefcase className="size-4.5 text-ink-500" aria-hidden="true" />
        Información profesional
      </h2>
      <div className="mt-3.5 grid grid-cols-1 gap-4.5 sm:grid-cols-3">
        <div>
          <Label htmlFor="perfil-area">Área de especialización</Label>
          <Input
            id="perfil-area"
            value={formulario.areaEspecializacion}
            onChange={(e) => actualizar('areaEspecializacion', e.target.value)}
            className="mt-1.5"
            aria-invalid={Boolean(errores.areaEspecializacion)}
          />
          <FieldError message={errores.areaEspecializacion} />
        </div>
        <div>
          <Label htmlFor="perfil-profesion">Profesión</Label>
          <Input
            id="perfil-profesion"
            value={formulario.profesion}
            onChange={(e) => actualizar('profesion', e.target.value)}
            className="mt-1.5"
            aria-invalid={Boolean(errores.profesion)}
          />
          <FieldError message={errores.profesion} />
        </div>
        <div>
          <Label htmlFor="perfil-trabajo-actual">Trabajo actual</Label>
          <Input
            id="perfil-trabajo-actual"
            value={formulario.trabajoActual}
            onChange={(e) => actualizar('trabajoActual', e.target.value)}
            className="mt-1.5"
            placeholder="Opcional"
          />
        </div>
        <div>
          <Label htmlFor="perfil-anios">Años de experiencia</Label>
          <Input
            id="perfil-anios"
            type="number"
            min={0}
            value={formulario.aniosExperiencia}
            onChange={(e) => {
              const valor = e.target.value === '' ? 0 : Number(e.target.value)
              actualizar('aniosExperiencia', Number.isFinite(valor) ? valor : 0)
            }}
            className="mt-1.5"
            aria-invalid={Boolean(errores.aniosExperiencia)}
          />
          <FieldError message={errores.aniosExperiencia} />
        </div>
        <div>
          <Label htmlFor="perfil-modalidad">Modalidad de atención</Label>
          <Select
            value={formulario.modalidadAtencion}
            onValueChange={(v) => actualizar('modalidadAtencion', v as ModalidadAtencion)}
          >
            <SelectTrigger id="perfil-modalidad" className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODALIDADES.map((m) => (
                <SelectItem key={m} value={m}>
                  {formatModalidadEtiqueta(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="perfil-tarifa">Tarifa referencial (USD/hora)</Label>
          <Input
            id="perfil-tarifa"
            type="number"
            min={0}
            step="0.01"
            value={formulario.tarifaReferencial}
            onChange={(e) => {
              const valor = e.target.value === '' ? 0 : Number(e.target.value)
              actualizar('tarifaReferencial', Number.isFinite(valor) ? valor : 0)
            }}
            className="mt-1.5"
            aria-invalid={Boolean(errores.tarifaReferencial)}
          />
          <FieldError message={errores.tarifaReferencial} />
        </div>
        <div>
          <Label htmlFor="perfil-pais-atencion">País de atención</Label>
          <Select value={formulario.paisAtencion} onValueChange={(v) => actualizar('paisAtencion', v)}>
            <SelectTrigger id="perfil-pais-atencion" className="mt-1.5">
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
          <FieldError message={errores.paisAtencion} />
        </div>
        <div>
          <Label htmlFor="perfil-ciudad-atencion">Ciudad de atención</Label>
          <Select value={formulario.ciudadAtencion} onValueChange={(v) => actualizar('ciudadAtencion', v)}>
            <SelectTrigger id="perfil-ciudad-atencion" className="mt-1.5">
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
          <FieldError message={errores.ciudadAtencion} />
        </div>
        <div>
          <Label htmlFor="perfil-zona-horaria">Zona horaria</Label>
          <Select value={formulario.zonaHoraria} onValueChange={(v) => actualizar('zonaHoraria', v)}>
            <SelectTrigger id="perfil-zona-horaria" className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ZONAS_HORARIAS.map((z) => (
                <SelectItem key={z} value={z}>
                  {z}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errores.zonaHoraria} />
        </div>
      </div>

      <div className="mt-4.5">
        <Label htmlFor="perfil-descripcion">Descripción profesional</Label>
        <Textarea
          id="perfil-descripcion"
          value={formulario.descripcionProfesional}
          onChange={(e) => actualizar('descripcionProfesional', e.target.value)}
          className="mt-1.5"
          rows={4}
          aria-invalid={Boolean(errores.descripcionProfesional)}
        />
        <FieldError message={errores.descripcionProfesional} />
      </div>

      <fieldset disabled className="mt-4.5 flex flex-col gap-3.5 border-t border-line-soft pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13.5px] font-semibold text-ink-900">Hoja de vida visible públicamente</p>
            <p className="text-[12px] text-ink-500">
              Permite que las empresas descarguen tu CV desde el marketplace.
            </p>
          </div>
          <Switch
            checked={formulario.cvVisible}
            onCheckedChange={() => actualizar('cvVisible', !formulario.cvVisible)}
            label="Hoja de vida visible públicamente"
          />
        </div>
      </fieldset>
      <p className="mt-2 text-[12px] text-ink-500">
        La visibilidad del CV se administrará desde una sección segura del perfil.
      </p>
    </Card>
  )
}
