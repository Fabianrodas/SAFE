import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CompanyOnboardingCatalogs } from '@/api/public'
import { FieldError } from '@/portal/components/FieldError'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import type { Empresa } from '@/portal/types'
import { AYUDA_EMPRESA } from '../ayudas-campos'
import { fechaActualEcuadorIso, type FormDraft } from './wizard'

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
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-razon-social">Razón social</Label><AyudaInfo tema="Razón social" texto={AYUDA_EMPRESA.razonSocial} /></div>
        <Input
          id="reg-razon-social"
          value={draft.general.razonSocial}
          onChange={(e) => onGeneralChange({ razonSocial: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.razonSocial} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-nombre-comercial">Nombre comercial</Label><AyudaInfo tema="Nombre comercial" texto={AYUDA_EMPRESA.nombreComercial} /></div>
        <Input
          id="reg-nombre-comercial"
          value={draft.nombre}
          onChange={(e) => onNombreChange(e.target.value)}
          className="mt-1.5"
        />
        <FieldError message={errors.nombre} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-ruc">RUC</Label><AyudaInfo tema="RUC" texto={AYUDA_EMPRESA.ruc} /></div>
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
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-tipo-contribuyente">Tipo de contribuyente</Label><AyudaInfo tema="Tipo de contribuyente" texto={AYUDA_EMPRESA.tipoContribuyente} /></div>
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
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-estructura">Estructura societaria</Label><AyudaInfo tema="Estructura societaria" texto={AYUDA_EMPRESA.estructuraSocietaria} /></div>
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
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-fecha-constitucion">Fecha de constitución</Label><AyudaInfo tema="Fecha de constitución" texto={AYUDA_EMPRESA.fechaConstitucion} /></div>
        <Input
          id="reg-fecha-constitucion"
          type="date"
          max={fechaActualEcuadorIso()}
          value={draft.general.fechaConstitucion}
          onChange={(e) => onGeneralChange({ fechaConstitucion: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.fechaConstitucion} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-num-empleados">Número de empleados</Label><AyudaInfo tema="Número de empleados" texto={AYUDA_EMPRESA.numeroEmpleados} /></div>
        <Input
          id="reg-num-empleados"
          type="number"
          min="0"
          max="10000000"
          step="1"
          value={draft.general.numeroEmpleados}
          onChange={(e) => onGeneralChange({ numeroEmpleados: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.numeroEmpleados} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-ventas-anuales">Ventas del último ejercicio (opcional)</Label><AyudaInfo tema="Ventas anuales" texto={AYUDA_EMPRESA.ventasAnuales} /></div>
        <Input
          id="reg-ventas-anuales"
          type="number"
          min="0"
          max="999999999999.99"
          step="0.01"
          value={draft.general.ventasAnuales}
          onChange={(e) => onGeneralChange({ ventasAnuales: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.ventasAnuales} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-periodo-ventas">Año de esas ventas</Label><AyudaInfo tema="Año de las ventas" texto={AYUDA_EMPRESA.periodoVentasAnuales} /></div>
        <Input
          id="reg-periodo-ventas"
          type="number"
          min="2000"
          max={fechaActualEcuadorIso().slice(0, 4)}
          step="1"
          value={draft.general.periodoVentasAnuales}
          onChange={(e) => onGeneralChange({ periodoVentasAnuales: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.periodoVentasAnuales} />
        <p className="mt-1.5 text-xs text-ink-600">Si no registras ventas o declaras cero, el tamaño se estima con el personal registrado.</p>
      </div>
    </div>
  )
}
