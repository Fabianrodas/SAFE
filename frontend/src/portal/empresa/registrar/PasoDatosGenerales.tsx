import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CompanyOnboardingCatalogs } from '@/api/public'
import { FieldError } from '@/portal/components/FieldError'
import type { Empresa } from '@/portal/types'
import type { FormDraft } from './wizard'

export function PasoDatosGenerales({
  draft,
  errors,
  catalogs,
  structureId,
  rucValidationMessage,
  onGeneralChange,
  onNombreChange,
  onRucChange,
  onTipoContribuyenteChange,
  onStructureChange,
}: {
  draft: FormDraft
  errors: Record<string, string>
  catalogs: CompanyOnboardingCatalogs | null
  structureId: string
  rucValidationMessage: string
  onGeneralChange: (patch: Partial<FormDraft['general']>) => void
  onNombreChange: (valor: string) => void
  onRucChange: (valor: string) => void
  onTipoContribuyenteChange: (valor: Empresa['general']['tipoContribuyente']) => void
  onStructureChange: (id: string) => void
}) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
      <div>
        <Label htmlFor="reg-razon-social">Razón social</Label>
        <Input
          id="reg-razon-social"
          value={draft.general.razonSocial}
          onChange={(e) => onGeneralChange({ razonSocial: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.razonSocial} />
      </div>
      <div>
        <Label htmlFor="reg-nombre-comercial">Nombre comercial</Label>
        <Input
          id="reg-nombre-comercial"
          value={draft.nombre}
          onChange={(e) => onNombreChange(e.target.value)}
          className="mt-1.5"
        />
        <FieldError message={errors.nombre} />
      </div>
      <div>
        <Label htmlFor="reg-ruc">RUC</Label>
        <Input
          id="reg-ruc"
          value={draft.ruc}
          onChange={(e) => onRucChange(e.target.value)}
          className="mt-1.5"
        />
        <FieldError message={errors.ruc} />
        {rucValidationMessage ? <p role="status" className="mt-1.5 text-xs text-emerald-deep">{rucValidationMessage}</p> : null}
      </div>
      <div>
        <Label htmlFor="reg-tipo-contribuyente">Tipo de contribuyente</Label>
        <Select
          value={draft.general.tipoContribuyente}
          onValueChange={(v) => onTipoContribuyenteChange(v as Empresa['general']['tipoContribuyente'])}
        >
          <SelectTrigger id="reg-tipo-contribuyente" className="mt-1.5">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {catalogs?.tipos_persona.map((option) => (
              <SelectItem key={option.codigo} value={option.nombre}>
                {option.nombre}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="reg-estructura">Estructura societaria</Label>
        <Select value={structureId} onValueChange={onStructureChange}>
          <SelectTrigger id="reg-estructura" className="mt-1.5">
            <SelectValue placeholder="Selecciona una opción" />
          </SelectTrigger>
          <SelectContent>
            {catalogs?.estructuras_societarias
              .filter((option) => option.tipo_persona === (draft.general.tipoContribuyente === 'Persona Natural' ? 'NATURAL' : 'JURIDICA'))
              .map((option) => (
                <SelectItem key={option.id} value={option.id}>{option.nombre}</SelectItem>
              ))}
          </SelectContent>
        </Select>
        <FieldError message={errors.estructura} />
      </div>
      <div>
        <Label htmlFor="reg-fecha-constitucion">Fecha de constitución</Label>
        <Input
          id="reg-fecha-constitucion"
          type="date"
          value={draft.general.fechaConstitucion}
          onChange={(e) => onGeneralChange({ fechaConstitucion: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.fechaConstitucion} />
      </div>
      <div>
        <Label htmlFor="reg-num-empleados">Número de empleados</Label>
        <Input
          id="reg-num-empleados"
          type="number"
          min="0"
          value={draft.general.numeroEmpleados}
          onChange={(e) => onGeneralChange({ numeroEmpleados: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.numeroEmpleados} />
      </div>
    </div>
  )
}
