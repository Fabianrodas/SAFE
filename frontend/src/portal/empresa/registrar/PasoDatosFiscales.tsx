import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CompanyOnboardingCatalogs } from '@/api/public'
import { FieldError } from '@/portal/components/FieldError'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_EMPRESA } from '../ayudas-campos'
import { SI_NO_OPTIONS } from '../empresa-form-options'
import type { FormDraft } from './wizard'

export function PasoDatosFiscales({
  fiscal,
  errors,
  catalogs,
  esSociedad,
  onFiscalChange,
}: {
  fiscal: FormDraft['fiscal']
  errors: Record<string, string>
  catalogs: CompanyOnboardingCatalogs | null
  esSociedad: boolean
  onFiscalChange: (patch: Partial<FormDraft['fiscal']>) => void
}) {
  return (
    <div className="mt-4 flex flex-col gap-4.5">
      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2">
        <div>
          <div className="flex items-center gap-1.5"><Label htmlFor="reg-regimen">Régimen tributario</Label><AyudaInfo tema="Régimen tributario" texto={AYUDA_EMPRESA.regimenTributario} /></div>
          <Select value={fiscal.regimenTributario} onValueChange={(v) => onFiscalChange({ regimenTributario: v })}>
            <SelectTrigger id="reg-regimen" className="mt-1.5">
              <SelectValue placeholder="Selecciona una opción" />
            </SelectTrigger>
            <SelectContent>
              {catalogs?.regimenes_tributarios
                .filter((option) => !esSociedad || option.codigo !== 'RIMPE_NEGOCIO_POPULAR')
                .map((option) => (
                <SelectItem key={option.codigo} value={option.nombre}>
                  {option.nombre}
                </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.regimenTributario} />
        </div>
        <div>
          <div className="flex items-center gap-1.5"><Label htmlFor="reg-actividad">Actividad económica</Label><AyudaInfo tema="Actividad económica" texto={AYUDA_EMPRESA.actividadEconomica} /></div>
          <Select value={fiscal.actividadEconomica} onValueChange={(v) => onFiscalChange({ actividadEconomica: v })}>
            <SelectTrigger id="reg-actividad" className="mt-1.5">
              <SelectValue placeholder="Selecciona una opción" />
            </SelectTrigger>
            <SelectContent>
              {catalogs?.actividades_economicas.map((option) => {
                const label = `${option.codigo} - ${option.nombre}`
                return <SelectItem key={option.id} value={label}>{label}</SelectItem>
              })}
            </SelectContent>
          </Select>
          <FieldError message={errors.actividadEconomica} />
        </div>
      </div>
      <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/25 dark:text-amber-100">
        SAFE no consulta si tu RUC está vigente ni confirma qué régimen te corresponde. Revisa el dato que consta en el SRI y valida con tu contador si cambian tu actividad o tus ingresos.
      </p>
      <div className="flex flex-wrap gap-6">
        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink-900">Obligado a llevar contabilidad <AyudaInfo tema="Obligado a llevar contabilidad" texto={AYUDA_EMPRESA.obligadoContabilidad} /></span>
          <div className="flex gap-2">
            {SI_NO_OPTIONS.map((o) => (
              <button
                key={o}
                type="button"
                disabled={esSociedad && o === 'No'}
                onClick={() => onFiscalChange({ obligadoContabilidad: o })}
                aria-pressed={fiscal.obligadoContabilidad === o}
                className={`min-h-11 min-w-[74px] rounded-lg border text-sm font-semibold ${
                  esSociedad && o === 'No'
                    ? 'cursor-not-allowed border-line bg-surface text-ink-400'
                    : fiscal.obligadoContabilidad === o
                    ? 'border-navy-600 bg-navy-600 text-white'
                    : 'border-line bg-card text-ink-700'
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-ink-900">Agente de retención <AyudaInfo tema="Agente de retención" texto={AYUDA_EMPRESA.agenteRetencion} /></span>
          <div className="flex gap-2">
            {SI_NO_OPTIONS.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => onFiscalChange({ agenteRetencion: o })}
                aria-pressed={fiscal.agenteRetencion === o}
                className={`min-h-11 min-w-[74px] rounded-lg border text-sm font-semibold ${
                  fiscal.agenteRetencion === o
                    ? 'border-navy-600 bg-navy-600 text-white'
                    : 'border-line bg-card text-ink-700'
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
        {esSociedad ? <p className="text-xs text-ink-600">Para una sociedad, llevar contabilidad es obligatorio.</p> : null}
      </div>
    </div>
  )
}
