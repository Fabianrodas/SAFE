import { useId, useMemo, useRef, useState } from 'react'
import { AHORA_ADMIN } from '@/portal/admin/catalogo'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import type { EntityRecord } from '@/portal/admin/types'
import { displayValue } from '@/portal/admin/lib/format'
import { getParameterRows, type AdminParameterData } from './parameterUtils'
import { isRequiredParameterValueBlank, type FormFieldSchema, type ParameterEntityId, type ParameterEntitySchema } from './schemas'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_PARAMETROS } from './ayudas-campos'

type FieldErrors = Record<string, string>
const EMPTY_DEFAULT_VALUES: Record<string, unknown> = {}

function initialValues(
  schema: ParameterEntitySchema,
  record: EntityRecord | null,
  defaults: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(schema.fields.map((field) => {
    const value = record?.[field.key] ?? defaults[field.key] ?? field.defaultValue ?? (field.type === 'checkbox' ? false : '')
    return [field.key, field.key === 'mejor_si_mayor' && typeof value === 'boolean'
      ? value ? 'MAYOR' : 'MENOR'
      : value]
  }))
}

function relationOptions(data: AdminParameterData, source: ParameterEntityId | 'modules', labelKey = 'nombre') {
  if (source === 'modules') {
    return data.modules.map((row) => ({ value: row.codigo, label: row.nombre || row.codigo }))
  }
  return getParameterRows(data, source).map((row) => ({
    value: row.id,
    label: String(row[labelKey] ?? row.codigo ?? row.id),
  }))
}

function fieldOptions(options: FormFieldSchema['options']) {
  return (options ?? []).map((option) => typeof option === 'string'
    ? { value: option, label: option || 'Sin selección' }
    : option)
}

/** Etiqueta del campo con su (i) del modo guiado cuando hay una explicación para esa clave. */
function Etiqueta({ field }: { field: FormFieldSchema }) {
  const ayuda = AYUDA_PARAMETROS[field.key as keyof typeof AYUDA_PARAMETROS]
  return ayuda ? <span className="inline-flex items-center gap-1.5">{field.label}<AyudaInfo tema={field.label} texto={ayuda} /></span> : <>{field.label}</>
}

/** Etiqueta de un control con su (i) al lado, fuera del <label>. */
function EtiquetaCampo({ field, id }: { field: FormFieldSchema; id: string }) {
  const ayuda = AYUDA_PARAMETROS[field.key as keyof typeof AYUDA_PARAMETROS]
  return <div className="flex items-center gap-1.5"><label htmlFor={id}>{field.label}</label>{ayuda ? <AyudaInfo tema={field.label} texto={ayuda} /> : null}</div>
}

function Field({ field, value, data, error, id, onChange }: {
  field: FormFieldSchema
  value: unknown
  data: AdminParameterData
  error?: string
  id: string
  onChange: (value: unknown) => void
}) {
  const errorId = `${id}-error`
  const describedBy = error ? errorId : undefined
  if (field.type === 'checkbox') {
    return <div className={field.full ? 'form-field md:col-span-2' : 'form-field'}><label htmlFor={id} className="flex min-h-11 items-center gap-2"><input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} aria-describedby={describedBy} />{field.label}</label>{error ? <p id={errorId} role="alert">{error}</p> : null}</div>
  }
  if (field.type === 'radio') {
    return <fieldset className={field.full ? 'form-field md:col-span-2' : 'form-field'} aria-describedby={describedBy}><legend><Etiqueta field={field} /></legend><div className="flex flex-wrap gap-2">{fieldOptions(field.options).map((option) => <label key={option.value} className="flex min-h-11 items-center gap-2"><input type="radio" name={id} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} aria-checked={value === option.value} />{option.label}</label>)}</div>{error ? <p id={errorId} role="alert">{error}</p> : null}</fieldset>
  }
  if (field.type === 'multiselect') {
    const options = field.optionsFrom ? relationOptions(data, field.optionsFrom, field.labelKey) : fieldOptions(field.options)
    const selected = Array.isArray(value) ? value.map(String) : []
    return <div className={field.full ? 'form-field md:col-span-2' : 'form-field'}><EtiquetaCampo field={field} id={id} /><select id={id} multiple value={selected} onChange={(event) => onChange(Array.from(event.currentTarget.selectedOptions, (option) => option.value))} aria-describedby={describedBy}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{error ? <p id={errorId} role="alert">{error}</p> : null}</div>
  }
  if (field.type === 'select') {
    const options = field.optionsFrom
      ? relationOptions(data, field.optionsFrom, field.labelKey)
      : fieldOptions(field.options)
    return <div className={field.full ? 'form-field md:col-span-2' : 'form-field'}><EtiquetaCampo field={field} id={id} /><select id={id} required={field.required} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} aria-describedby={describedBy}>{field.nullable ? <option value="">{field.nullableLabel ?? 'Sin relación'}</option> : <option value="">Seleccionar</option>}{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{error ? <p id={errorId} role="alert">{error}</p> : null}</div>
  }
  if (field.type === 'textarea' || field.type === 'json') {
    const shown = field.type === 'json' && typeof value === 'object' && value !== null
      ? JSON.stringify(value, null, 2)
      : displayValue(value) === '—' ? '' : String(value ?? '')
    return <div className={field.full ? 'form-field md:col-span-2' : 'form-field'}><EtiquetaCampo field={field} id={id} /><textarea id={id} required={field.required} value={shown} onChange={(event) => onChange(event.target.value)} aria-describedby={describedBy} />{error ? <p id={errorId} role="alert">{error}</p> : null}</div>
  }
  return <div className={field.full ? 'form-field md:col-span-2' : 'form-field'}><EtiquetaCampo field={field} id={id} /><input id={id} required={field.required} type={field.type ?? 'text'} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} aria-describedby={describedBy} />{error ? <p id={errorId} role="alert">{error}</p> : null}</div>
}

export function AdminParameterFormDialog({
  open,
  onClose,
  schema,
  record,
  data,
  requiresStepUp = false,
  defaultValues = EMPTY_DEFAULT_VALUES,
  titleOverride,
  onSave,
}: {
  open: boolean
  onClose: () => void
  schema: ParameterEntitySchema
  record: EntityRecord | null
  data: AdminParameterData
  requiresStepUp?: boolean
  defaultValues?: Record<string, unknown>
  titleOverride?: string
  onSave: (row: EntityRecord, stepUpCode?: string) => void | Promise<void>
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => initialValues(schema, record, defaultValues))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [totpCode, setTotpCode] = useState('')
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)
  const baseId = useId().replace(/:/g, '')
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({})
  const title = useMemo(() => titleOverride ?? (record ? `Editar ${schema.singular}` : `Crear ${schema.singular}`), [record, schema.singular, titleOverride])
  const idFor = (key: string) => `${baseId}-${key}`
  const submit = async () => {
    const nextValues: Record<string, unknown> = {}
    const nextErrors: FieldErrors = {}
    for (const field of schema.fields) {
      let value = values[field.key]
      if (field.required && isRequiredParameterValueBlank(value)) {
        nextErrors[field.key] = `${field.label} es obligatorio.`
      }
      if (field.type === 'number') {
        if (value === '' || value === null || value === undefined) value = null
        else {
          const number = Number(value)
          if (!Number.isFinite(number)) nextErrors[field.key] = `${field.label} debe ser un número válido.`
          else value = number
        }
      }
      if (field.type === 'json' && typeof value === 'string') {
        try { value = value.trim() ? JSON.parse(value) : null } catch { nextErrors[field.key] = `${field.label} debe contener JSON válido.` }
      }
      if (field.valueAs === 'boolean' && value !== '') value = value === 'true'
      if (field.nullable && value === '') value = null
      nextValues[field.key] = value
    }
    setErrors(nextErrors)
    const firstError = Object.keys(nextErrors)[0]
    if (firstError) {
      requestAnimationFrame(() => document.getElementById(idFor(firstError))?.focus())
      return
    }
    if (requiresStepUp && totpCode !== '' && !/^\d{6,8}$/.test(totpCode)) {
      setErrors({ stepUp: 'Ingresa un código de 6 a 8 dígitos.' })
      return
    }
    setSaving(true)
    setServerError('')
    try {
      await onSave(
        { ...(record ?? { id: crypto.randomUUID(), created_at: AHORA_ADMIN }), ...nextValues, updated_at: AHORA_ADMIN },
        requiresStepUp ? totpCode : undefined,
      )
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'No pudimos guardar los cambios. Intenta nuevamente.')
    } finally {
      setSaving(false)
    }
  }
  return <AdminDialog open={open} title={title} description={schema.description} onClose={onClose} wide footer={<><AdminButton onClick={onClose} disabled={saving}>Cancelar</AdminButton><AdminButton variant="primary" onClick={() => void submit()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</AdminButton></>}>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {schema.fields.map((field) => <div key={field.key} ref={(element) => { fieldRefs.current[field.key] = element }} className={field.full ? 'md:col-span-2' : ''}><Field field={field} value={values[field.key]} data={data} error={errors[field.key]} id={idFor(field.key)} onChange={(value) => { setValues((current) => ({ ...current, [field.key]: value })); setErrors((current) => { const copy = { ...current }; delete copy[field.key]; return copy }) }} /></div>)}
      {schema.id === 'obligationRules' ? <p className="md:col-span-2 text-sm" role="note">Las fórmulas solo se validan por sintaxis. Requieren revisión experta antes de producción y no se ejecutan.</p> : null}
      {requiresStepUp ? <div className="form-field md:col-span-2">
        <label htmlFor={`${baseId}-totp`}>Código de autenticación</label>
        <p>Se solicita cuando no hay una verificación MFA vigente.</p>
        <input id={`${baseId}-totp`} inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={totpCode} onChange={(event) => { setTotpCode(event.target.value); setErrors((current) => { const copy = { ...current }; delete copy.stepUp; return copy }) }} aria-describedby={errors.stepUp ? `${baseId}-totp-error` : undefined} />
        {errors.stepUp ? <p id={`${baseId}-totp-error`} role="alert">{errors.stepUp}</p> : null}
      </div> : null}
      {serverError ? <p className="md:col-span-2" role="alert">{serverError}</p> : null}
    </div>
  </AdminDialog>
}
