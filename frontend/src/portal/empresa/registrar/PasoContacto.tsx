import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CompanyOnboardingCatalogs } from '@/api/public'
import { FieldError } from '@/portal/components/FieldError'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_EMPRESA } from '../ayudas-campos'
import type { FormDraft } from './wizard'

export function PasoContacto({
  draft,
  errors,
  catalogs,
  onContactoChange,
  onRepresentanteChange,
  onUbicacionChange,
}: {
  draft: FormDraft
  errors: Record<string, string>
  catalogs: CompanyOnboardingCatalogs | null
  onContactoChange: (patch: Partial<FormDraft['contacto']>) => void
  onRepresentanteChange: (patch: Partial<FormDraft['representante']>) => void
  onUbicacionChange: (patch: Partial<FormDraft['ubicacion']>) => void
}) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-correo">Correo</Label><AyudaInfo tema="Correo" texto={AYUDA_EMPRESA.correo} /></div>
        <Input
          id="reg-correo"
          type="email"
          value={draft.contacto.correo}
          onChange={(e) => onContactoChange({ correo: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.correo} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-telefono">Teléfono</Label><AyudaInfo tema="Teléfono" texto={AYUDA_EMPRESA.telefono} /></div>
        <Input
          id="reg-telefono"
          value={draft.contacto.telefono}
          onChange={(e) => onContactoChange({ telefono: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.telefono} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-sitio-web">Sitio web (opcional)</Label><AyudaInfo tema="Sitio web" texto={AYUDA_EMPRESA.sitioWeb} /></div>
        <Input
          id="reg-sitio-web"
          value={draft.contacto.sitioWeb}
          onChange={(e) => onContactoChange({ sitioWeb: e.target.value })}
          className="mt-1.5"
        />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-rep-nombre">Nombre del representante legal</Label><AyudaInfo tema="Representante legal" texto={AYUDA_EMPRESA.representanteLegal} /></div>
        <Input
          id="reg-rep-nombre"
          value={draft.representante.nombre}
          onChange={(e) => onRepresentanteChange({ nombre: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.representanteNombre} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-rep-cedula">Cédula del representante</Label><AyudaInfo tema="Cédula del representante" texto={AYUDA_EMPRESA.cedulaRepresentante} /></div>
        <Input
          id="reg-rep-cedula"
          value={draft.representante.cedula}
          onChange={(e) => onRepresentanteChange({ cedula: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.representanteCedula} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-provincia">Provincia</Label><AyudaInfo tema="Provincia" texto={AYUDA_EMPRESA.provincia} /></div>
        <Select value={draft.ubicacion.provincia} onValueChange={(v) => onUbicacionChange({ provincia: v })}>
          <SelectTrigger id="reg-provincia" className="mt-1.5">
            <SelectValue placeholder="Selecciona una opción" />
          </SelectTrigger>
          <SelectContent>
            {catalogs?.provincias.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError message={errors.provincia} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-ciudad">Ciudad</Label><AyudaInfo tema="Ciudad" texto={AYUDA_EMPRESA.ciudad} /></div>
        <Input
          id="reg-ciudad"
          value={draft.ubicacion.ciudad}
          onChange={(e) => onUbicacionChange({ ciudad: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.ciudad} />
      </div>
      <div>
        <div className="flex items-center gap-1.5"><Label htmlFor="reg-direccion">Dirección</Label><AyudaInfo tema="Dirección" texto={AYUDA_EMPRESA.direccion} /></div>
        <Input
          id="reg-direccion"
          value={draft.ubicacion.direccion}
          onChange={(e) => onUbicacionChange({ direccion: e.target.value })}
          className="mt-1.5"
        />
        <FieldError message={errors.direccion} />
      </div>
    </div>
  )
}
