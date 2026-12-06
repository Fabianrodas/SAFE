import { useId, useState, type FormEvent } from 'react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { etiqueta } from '@/portal/admin/lib/etiquetas'
import { AYUDA_PLANES } from './ayudas-campos'
import { Stepper } from '@/components/Stepper'
import { ApiRequestError, type AdminPlanModule } from '@/api/public'
import { AHORA_ADMIN } from '@/portal/admin/catalogo'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import type { PlanRecord } from '@/portal/admin/types'

/** Nombre legible de cada límite del plan. */
const LIMITE_ETIQUETA: Record<string, string> = {
  EMPRESAS: 'Límite de empresas',
  SIMULACIONES_MENSUALES: 'Simulaciones por mes',
  CONTACTOS_MENSUALES: 'Contactos por mes',
  INFORMES_MENSUALES: 'Informes por mes',
}

type NumericPlanField = 'precio_mensual' | 'dias_prueba' | 'orden_visualizacion'
type PlanErrors = Record<string, string>
type LimitCode = 'EMPRESAS' | 'SIMULACIONES_MENSUALES' | 'CONTACTOS_MENSUALES' | 'INFORMES_MENSUALES'
const DEFAULT_LIMITS: Record<LimitCode, number> = {
  EMPRESAS: 1,
  SIMULACIONES_MENSUALES: 3,
  CONTACTOS_MENSUALES: 2,
  INFORMES_MENSUALES: 2,
}
const REQUIRED_LIMIT_CODES = Object.keys(DEFAULT_LIMITS) as LimitCode[]
const steps = ['Información general', 'Precio y configuración', 'Módulos y límites']
const fieldStep: Record<string, number> = {
  nombre: 0,
  codigo: 0,
  orden_visualizacion: 0,
  precio_mensual: 1,
  dias_prueba: 1,
}
const stepFor = (field: string) => field.startsWith('limit-') ? 2 : fieldStep[field] ?? 0

function blankPlan(nextOrder: number, modules: AdminPlanModule[]): PlanRecord {
  return {
    id: crypto.randomUUID(),
    codigo: 'NUEVO_PLAN',
    nombre: 'Nuevo plan',
    descripcion: '',
    precio_mensual: 0,
    moneda: 'USD',
    dias_prueba: 14,
    nivel_soporte: 'GENERAL',
    renovacion_automatica_default: true,
    orden_visualizacion: nextOrder,
    activo: true,
    disponible_venta: true,
    disponible_comercialmente: true,
    updated_at: AHORA_ADMIN,
    users: 0,
    suscripciones_protegidas: 0,
    current_users: 0,
    current_subscriptions: 0,
    trial_users: 0,
    trial_subscriptions: 0,
    scheduled_users: 0,
    scheduled_subscriptions: 0,
    historical_users: 0,
    pagos_pendientes: 0,
    modules: modules.some((module) => module.codigo === 'EMPRESAS') ? ['EMPRESAS'] : [],
    limits: { ...DEFAULT_LIMITS },
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID') {
    return 'El código no es válido o ya venció. Revisa tu aplicación MFA e intenta de nuevo.'
  }
  return error instanceof Error ? error.message : 'No se pudo guardar el plan. Intenta nuevamente.'
}

export function AdminPlanDialog({ plan, open, onClose, modules, existingPlans, nextOrder, onSave }: {
  plan: PlanRecord | null
  open: boolean
  onClose: () => void
  modules: AdminPlanModule[]
  existingPlans: PlanRecord[]
  nextOrder: number
  onSave: (plan: PlanRecord, totpCode: string) => Promise<void>
}) {
  const [form, setForm] = useState<PlanRecord>(() =>
    plan ? JSON.parse(JSON.stringify(plan)) as PlanRecord : blankPlan(nextOrder, modules))
  const [errors, setErrors] = useState<PlanErrors>({})
  const [step, setStep] = useState(0)
  const [totpCode, setTotpCode] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const baseId = useId().replace(/:/g, '')
  const formId = `${baseId}-form`
  const termsLocked = Boolean(plan && (plan.suscripciones_protegidas > 0 || plan.pagos_pendientes > 0))
  const codeProtected = termsLocked || plan?.codigo === 'ESENCIAL'

  const idFor = (field: string) => `${baseId}-${field}`
  const errorFor = (field: string) => errors[field]
    ? <p id={`${idFor(field)}-error`} role="alert">{errors[field]}</p>
    : null
  const set = <K extends keyof PlanRecord>(key: K, value: PlanRecord[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const setNumeric = (field: NumericPlanField, value: string) =>
    set(field, value as unknown as number)
  const setLimit = (code: LimitCode, value: string) =>
    setForm((current) => ({ ...current, limits: { ...current.limits, [code]: value as unknown as number } }))
  const toggleModule = (code: string) =>
    set('modules', form.modules.includes(code)
      ? form.modules.filter((item) => item !== code)
      : [...form.modules, code])

  const validate = () => {
    const next: PlanErrors = {}
    const normalizedCode = form.codigo.trim().toLocaleUpperCase('es')
    if (!form.nombre.trim()) next.nombre = 'El nombre es obligatorio.'
    if (!normalizedCode) next.codigo = 'El código es obligatorio.'
    else if (existingPlans.some((item) => item.id !== form.id && item.codigo.trim().toLocaleUpperCase('es') === normalizedCode)) {
      next.codigo = 'Ya existe un plan con este código.'
    }
    for (const field of ['precio_mensual', 'dias_prueba', 'orden_visualizacion'] as NumericPlanField[]) {
      const raw = String(form[field]).trim()
      const value = Number(raw)
      if (!raw || !Number.isFinite(value) || value < 0) {
        next[field] = 'Ingresa un número finito mayor o igual a cero.'
      }
    }
    if (form.modules.length === 0) next.modules = 'Selecciona al menos un módulo.'
    if (REQUIRED_LIMIT_CODES.some((code) => !Number.isInteger(Number(form.limits[code])) || Number(form.limits[code]) < 0)) {
      next.limits = 'Configura los cuatro límites con enteros mayores o iguales a cero.'
    }
    setErrors(next)
    const first = Object.keys(next)[0]
    if (first) {
      setStep(stepFor(first))
      requestAnimationFrame(() => document.getElementById(idFor(first))?.focus())
    }
    return Object.keys(next).length === 0
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || !validate()) return
    if (!/^\d{6,8}$/.test(totpCode)) {
      setErrors((current) => ({ ...current, totp: 'Ingresa un código de 6 a 8 dígitos.' }))
      return
    }
    setSaving(true)
    setSaveError('')
    try {
      await onSave({
        ...form,
        codigo: form.codigo.trim().toLocaleUpperCase('es'),
        nombre: form.nombre.trim(),
        descripcion: form.descripcion.trim(),
        precio_mensual: Number(Number(form.precio_mensual).toFixed(2)),
        dias_prueba: Number(form.dias_prueba),
        orden_visualizacion: Number(form.orden_visualizacion),
        modules: [...form.modules].sort(),
        limits: Object.fromEntries(REQUIRED_LIMIT_CODES.map((code) => [code, Number(form.limits[code])])),
      }, totpCode)
      onClose()
    } catch (error) {
      setSaveError(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const textField = (
    field: 'nombre' | 'codigo',
    label: string,
    disabled = false,
  ) => <div className="form-field">
    <label htmlFor={idFor(field)}>{label}</label>
    <input
      id={idFor(field)}
      value={form[field]}
      disabled={saving || disabled}
      onChange={(event) => set(field, event.target.value)}
      aria-describedby={errors[field] ? `${idFor(field)}-error` : undefined}
    />
    {errorFor(field)}
  </div>

  const numberField = (
    field: NumericPlanField,
    label: string,
    disabled = false,
  ) => <div className="form-field">
    <label htmlFor={idFor(field)}>{label}</label>
    <input
      id={idFor(field)}
      type="number"
      min="0"
      step={field === 'precio_mensual' ? '0.01' : '1'}
      value={form[field]}
      disabled={saving || disabled}
      onChange={(event) => setNumeric(field, event.target.value)}
      aria-describedby={errors[field] ? `${idFor(field)}-error` : undefined}
    />
    {errorFor(field)}
  </div>

  const isLast = step === steps.length - 1
  return <AdminDialog
    open={open}
    title={plan ? `Editar ${plan.nombre}` : 'Crear plan'}
    description="Configura precio, límites y módulos disponibles."
    onClose={() => { if (!saving) onClose() }}
    wide
    footer={<>
      <AdminButton disabled={saving} onClick={onClose}>Cancelar</AdminButton>
      {step > 0 ? <AdminButton disabled={saving} type="button" onClick={() => setStep((current) => current - 1)}>Anterior</AdminButton> : null}
      {isLast
        ? <AdminButton variant="primary" type="submit" form={formId} disabled={saving || !/^\d{6,8}$/.test(totpCode)}>
          {saving ? 'Guardando…' : 'Guardar plan'}
        </AdminButton>
        : <AdminButton variant="primary" type="button" disabled={saving} onClick={() => setStep((current) => current + 1)}>Siguiente</AdminButton>}
    </>}
  >
    <Stepper steps={steps} current={step} />
    {termsLocked ? <p role="note" className="my-4 rounded-lg border border-amber-brand/40 bg-amber-soft p-3 text-[13px] text-ink-900">
      Condiciones bloqueadas: este plan tiene suscripciones vigentes o pagos pendientes. Puedes cambiar su nombre, descripción, orden y disponibilidad para nuevas ventas.
    </p> : null}
    <form id={formId} onSubmit={(event) => { void submit(event) }} className="mt-6">
      {step === 0 ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {textField('nombre', 'Nombre')}
        {textField('codigo', 'Código', codeProtected)}
        <div className="form-field md:col-span-2">
          <label htmlFor={idFor('descripcion')}>Descripción</label>
          <textarea
            id={idFor('descripcion')}
            value={form.descripcion}
            disabled={saving}
            onChange={(event) => set('descripcion', event.target.value)}
          />
        </div>
        <div className="form-field">
          <span>Moneda</span>
          <p>USD</p>
        </div>
        <div className="form-field">
          <div className="flex items-center gap-1.5"><label htmlFor={idFor('nivel_soporte')}>Nivel de soporte</label><AyudaInfo tema="Nivel de soporte" texto={AYUDA_PLANES.soporte} /></div>
          <select
            id={idFor('nivel_soporte')}
            value={form.nivel_soporte}
            disabled={saving || termsLocked}
            onChange={(event) => set('nivel_soporte', event.target.value)}
          >
            <option value="GENERAL">General</option>
            <option value="ESTANDAR">Estándar</option>
            <option value="PRIORITARIO">Prioritario</option>
            <option value="PRIORITARIO_DEDICADO">Prioritario dedicado</option>
            <option value="DEDICADO">Dedicado</option>
          </select>
        </div>
        {numberField('orden_visualizacion', 'Orden de visualización')}
      </div> : null}
      {step === 1 ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {numberField('precio_mensual', 'Precio mensual', termsLocked)}
        {numberField('dias_prueba', 'Días de prueba', termsLocked)}
        <div className="form-field flex flex-col gap-2 md:col-span-2">
          <label htmlFor={idFor('renovacion')} className="flex min-h-11 items-center gap-2">
            <input id={idFor('renovacion')} type="checkbox" checked={form.renovacion_automatica_default} disabled={saving || termsLocked} onChange={(event) => set('renovacion_automatica_default', event.target.checked)} />
            Renovación automática predeterminada
          </label>
          <label htmlFor={idFor('activo')} className="flex min-h-11 items-center gap-2">
            <input id={idFor('activo')} type="checkbox" checked={form.activo} disabled={saving || termsLocked} onChange={(event) => set('activo', event.target.checked)} />
            Plan activo
          </label>
          <label htmlFor={idFor('disponible_venta')} className="flex min-h-11 items-center gap-2">
            <input id={idFor('disponible_venta')} type="checkbox" checked={form.disponible_venta} disabled={saving} onChange={(event) => set('disponible_venta', event.target.checked)} />
            Disponible para nuevas ventas
          </label>
        </div>
      </div> : null}
      {step === 2 ? <div className="grid grid-cols-1 gap-6">
        <fieldset className="form-field" disabled={saving || termsLocked}>
          <legend className="flex items-center gap-1.5">Módulos habilitados<AyudaInfo tema="Módulos habilitados" texto={AYUDA_PLANES.modulosPlan} /></legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {modules.map((module) => <label
              className="flex min-h-11 items-center gap-2"
              htmlFor={idFor(`module-${module.codigo}`)}
              key={module.codigo}
            >
              <input
                id={idFor(`module-${module.codigo}`)}
                type="checkbox"
                checked={form.modules.includes(module.codigo)}
                onChange={() => toggleModule(module.codigo)}
              />
              {module.nombre}
            </label>)}
          </div>
          {errors.modules ? <p role="alert">{errors.modules}</p> : null}
        </fieldset>
        <fieldset className="form-field" disabled={saving || termsLocked}>
          <legend className="flex items-center gap-1.5">Límites del plan<AyudaInfo tema="Límites del plan" texto={AYUDA_PLANES.limites} /></legend>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {REQUIRED_LIMIT_CODES.map((code) => <div className="form-field" key={code}>
              <label htmlFor={idFor(`limit-${code}`)}>{LIMITE_ETIQUETA[code] ?? `Límite de ${etiqueta(code).toLowerCase()}`}</label>
              <input
                id={idFor(`limit-${code}`)}
                type="number"
                min="0"
                step="1"
                value={form.limits[code] ?? ''}
                onChange={(event) => setLimit(code, event.target.value)}
                aria-describedby={errors.limits ? `${idFor('limits')}-error` : undefined}
              />
            </div>)}
          </div>
          {errors.limits ? <p id={idFor('limits-error')} role="alert">{errors.limits}</p> : null}
        </fieldset>
        <div className="form-field">
          <label htmlFor={idFor('totp')}>Código de autenticación</label>
          <input
            id={idFor('totp')}
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6,8}"
            maxLength={8}
            value={totpCode}
            disabled={saving}
            onChange={(event) => {
              setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8))
              setErrors((current) => ({ ...current, totp: '' }))
            }}
            aria-describedby={errors.totp ? `${idFor('totp')}-error` : undefined}
          />
          {errorFor('totp')}
          <p className="text-sm text-ink-600">Confirma este cambio con el código de tu aplicación MFA.</p>
        </div>
        {saveError ? <p role="alert">{saveError}</p> : null}
      </div> : null}
    </form>
  </AdminDialog>
}
