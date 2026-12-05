import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FileText, Mail, ShieldCheck, Upload, X } from 'lucide-react'
import { ApiRequestError, submitProfessionalApplication } from '@/api/public'
import type { ProfessionalApplicationResponse } from '@/api/public'
import type { ApplicationFieldErrors, DraftValues } from './postulacionDraftStore'
import type { ProfessionalApplicationInput } from '@/api/public'
import { usePostulacionDraft } from './usePostulacionDraft'
import { Stepper } from '@/components/Stepper'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

const pasos = ['Datos personales', 'Perfil profesional', 'Atención y disponibilidad', 'Confirmación']
const dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

const FIELD_STEP: Record<string, number> = {
  nombres: 0, apellidos: 0, correo: 0, telefono: 0, pais: 0, ciudad: 0,
  area_especializacion: 1, especialidad_principal: 1, trabajo_actual: 1,
  numero_licencia: 1, entidad_emisora: 1, cv: 1, credencial: 1, foto: 1,
  como_llego_safe: 2, descripcion_profesional: 2, modalidad_atencion: 2,
  tarifa_referencial: 2, dias_disponibles: 2, hora_inicio_referencial: 2,
  hora_fin_referencial: 2, acepta_validacion: 3, acepta_terminos: 3,
}
const FIELD_ID: Record<string, string> = {
  area_especializacion: 'area', especialidad_principal: 'especialidad', trabajo_actual: 'trabajo',
  numero_licencia: 'licencia', entidad_emisora: 'entidad', como_llego_safe: 'como-llego',
  descripcion_profesional: 'descripcion', modalidad_atencion: 'modalidad',
  tarifa_referencial: 'tarifa', hora_inicio_referencial: 'horario-desde',
  hora_fin_referencial: 'horario-hasta', acepta_validacion: 'postulacion-acepto',
  acepta_terminos: 'postulacion-acepto',
}

function pasoDeCampo(field: string): number | undefined {
  return FIELD_STEP[field]
}

function validationErrorsForStep(step: number, draft: DraftValues): ApplicationFieldErrors {
  const errors: ApplicationFieldErrors = {}
  const add = (field: string, message: string) => { errors[field] = [message] }
  if (step === 0) {
    if (!draft.nombres.trim()) add('nombres', 'Ingresa tus nombres.')
    else if (draft.nombres.trim().length > 100) add('nombres', 'Usa máximo 100 caracteres.')
    if (!draft.apellidos.trim()) add('apellidos', 'Ingresa tus apellidos.')
    else if (draft.apellidos.trim().length > 100) add('apellidos', 'Usa máximo 100 caracteres.')
    if (!draft.correo.trim()) add('correo', 'Ingresa tu correo electrónico.')
    else if (draft.correo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.correo.trim())) {
      add('correo', 'Ingresa un correo electrónico válido.')
    }
    if (!draft.telefono.trim()) add('telefono', 'Ingresa tu teléfono.')
    else if (!/^[0-9+(). -]{7,30}$/.test(draft.telefono.trim())) {
      add('telefono', 'Ingresa entre 7 y 30 caracteres usando números y signos +, (), punto o guion.')
    }
    if (draft.pais.length > 80) add('pais', 'Usa máximo 80 caracteres.')
    if (draft.ciudad.length > 100) add('ciudad', 'Usa máximo 100 caracteres.')
  }
  if (step === 1) {
    if (!draft.area_especializacion.trim()) add('area_especializacion', 'Selecciona un área de especialización.')
    if (!draft.cv) add('cv', 'Adjunta tu hoja de vida en PDF.')
    const lengthLimits: Partial<Record<keyof ProfessionalApplicationInput, number>> = {
      especialidad_principal: 120,
      trabajo_actual: 180,
      numero_licencia: 100,
      entidad_emisora: 180,
    }
    for (const field of Object.keys(lengthLimits) as Array<keyof ProfessionalApplicationInput>) {
      const limit = lengthLimits[field]
      const value = String(draft[field] ?? '')
      if (limit !== undefined && value.length > limit) add(String(field), `Usa máximo ${limit} caracteres.`)
    }
  }
  if (step === 2) {
    if (!draft.descripcion_profesional.trim()) add('descripcion_profesional', 'Cuéntanos brevemente sobre tu experiencia profesional.')
    else if (draft.descripcion_profesional.length > 5000) add('descripcion_profesional', 'Usa máximo 5000 caracteres.')
    if (draft.tarifa_referencial !== '') {
      const rate = draft.tarifa_referencial.trim()
      const matches = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(rate)
      const integerDigits = (rate.split('.')[0] || '0').replace(/^0+/, '').length
      if (!matches || integerDigits > 16) {
        add('tarifa_referencial', 'Ingresa una tarifa válida igual o mayor a cero, con hasta dos decimales.')
      }
    }
    const hasStart = Boolean(draft.hora_inicio_referencial)
    const hasEnd = Boolean(draft.hora_fin_referencial)
    if (hasStart !== hasEnd) {
      add('hora_inicio_referencial', 'Completa la hora de inicio y la hora final.')
      add('hora_fin_referencial', 'Completa la hora de inicio y la hora final.')
    } else if (hasStart && hasEnd && draft.hora_fin_referencial <= draft.hora_inicio_referencial) {
      add('hora_fin_referencial', 'La hora final debe ser posterior a la hora de inicio.')
    }
  }
  return errors
}

function FormField({
  label, id, field, type = 'text', placeholder, className,
}: {
  label: string
  id: string
  field: { [Key in keyof ProfessionalApplicationInput]-?: NonNullable<ProfessionalApplicationInput[Key]> extends string ? Key : never }[keyof ProfessionalApplicationInput]
  type?: string
  placeholder?: string
  className?: string
}) {
  const { draft, update, fieldErrors } = useApplicationDraft()
  const message = fieldErrors[field]?.[0]
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        placeholder={placeholder}
        value={String(draft[field])}
        onChange={(event) => update(field, event.target.value as DraftValues[typeof field])}
        className="mt-1.5"
        aria-invalid={Boolean(message)}
        aria-describedby={message ? `${id}-error` : undefined}
      />
      {message && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{message}</p>}
    </div>
  )
}

function useApplicationDraft() {
  return usePostulacionDraft()
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

type UploadName = 'cv' | 'credencial' | 'foto'

function ApplicationUpload({ name, label, accept, maxMb }: {
  name: UploadName
  label: string
  accept: string
  maxMb: number
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { draft, update, fieldErrors } = useApplicationDraft()
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = draft[name]
  const fieldError = fieldErrors[name]?.[0]
  const previewUrl = useMemo(
    () => (name === 'cv' && file?.type === 'application/pdf' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : null),
    [file, name],
  )

  useEffect(() => () => {
    if (previewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  function pickFile(candidate: File | null | undefined) {
    if (!candidate) return
    const extension = candidate.name.split('.').pop()?.toLowerCase() ?? ''
    const allowed = name === 'cv'
      ? ['pdf']
      : name === 'credencial'
        ? ['pdf', 'jpg', 'jpeg', 'png']
        : ['jpg', 'jpeg', 'png']
    if (!allowed.includes(extension)) {
      setError(`El archivo debe ser ${accept}.`)
      return
    }
    if (candidate.size > maxMb * 1024 * 1024) {
      setError(`El archivo supera el máximo de ${maxMb} MB.`)
      return
    }
    setError(null)
    update(name, candidate)
  }

  function clearFile() {
    update(name, null)
    if (inputRef.current) inputRef.current.value = ''
    setError(null)
  }

  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <input
        ref={inputRef}
        id={name}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => pickFile(event.target.files?.[0])}
        aria-describedby={`${name}-help${error || fieldError ? ` ${name}-error` : ''}`}
        aria-invalid={Boolean(error || fieldError)}
      />
      {!file ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragOver(false)
            pickFile(event.dataTransfer.files?.[0])
          }}
          className={cn(
            'mt-1.5 flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors duration-200',
            dragOver ? 'border-navy-500 bg-navy-100/60' : 'border-line bg-surface hover:border-navy-400 hover:bg-navy-100/30',
          )}
        >
          <span className="grid h-10 w-10 place-items-center rounded-full bg-navy-100 text-navy-700">
            <Upload className="h-5 w-5" />
          </span>
          <span className="text-sm font-medium text-ink-900">Arrastra el archivo o haz clic para elegirlo</span>
          <span id={`${name}-help`} className="text-xs text-ink-500">{accept} · Máximo {maxMb} MB</span>
        </button>
      ) : (
        <div className="animate-safe-pop-in mt-1.5 overflow-hidden rounded-lg border border-line">
          <div className="flex items-center gap-3 bg-surface p-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
              <p className="text-xs text-ink-500">{formatFileSize(file.size)}</p>
            </div>
            <button
              type="button"
              aria-label={`Quitar ${label.toLowerCase()}`}
              onClick={clearFile}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-500 transition-colors hover:bg-line/70 hover:text-ink-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {previewUrl && (
            <iframe
              src={`${previewUrl}#toolbar=0`}
              title={`Vista previa de ${file.name}`}
              className="h-72 w-full border-t border-line bg-white sm:h-80"
            />
          )}
        </div>
      )}
      {(error || fieldError) && <p id={`${name}-error`} role="alert" className="mt-1 text-sm text-red-700">{error || fieldError}</p>}
    </div>
  )
}

function PasoDatosPersonales() {
  const { draft, update } = useApplicationDraft()
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Nombres" id="nombres" field="nombres" />
      <FormField label="Apellidos" id="apellidos" field="apellidos" />
      <FormField label="Correo electrónico" id="correo" field="correo" type="email" />
      <FormField label="Teléfono" id="telefono" field="telefono" type="tel" />
      <div>
        <Label htmlFor="pais">País</Label>
        <Select value={draft.pais} onValueChange={(value) => update('pais', value)}>
          <SelectTrigger id="pais" className="mt-1.5"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Ecuador">Ecuador</SelectItem>
            <SelectItem value="Colombia">Colombia</SelectItem>
            <SelectItem value="Perú">Perú</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <FormField label="Ciudad" id="ciudad" field="ciudad" placeholder="Ej. Guayaquil" />
    </div>
  )
}

function PasoPerfilProfesional() {
  const { draft, update, fieldErrors } = useApplicationDraft()
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="area">Área de especialización</Label>
        <Select value={draft.area_especializacion} onValueChange={(value) => update('area_especializacion', value)}>
          <SelectTrigger id="area" className="mt-1.5" aria-invalid={Boolean(fieldErrors.area_especializacion)} aria-describedby={fieldErrors.area_especializacion ? 'area-error' : undefined}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Contabilidad y tributación">Contabilidad y tributación</SelectItem>
            <SelectItem value="Derecho societario y laboral">Derecho societario y laboral</SelectItem>
            <SelectItem value="Planificación financiera">Planificación financiera</SelectItem>
            <SelectItem value="Auditoría y control">Auditoría y control</SelectItem>
          </SelectContent>
        </Select>
        {fieldErrors.area_especializacion?.[0] && <p id="area-error" className="mt-1 text-sm text-red-700">{fieldErrors.area_especializacion[0]}</p>}
      </div>
      <FormField label="Especialidad principal" id="especialidad" field="especialidad_principal" placeholder="Ej. Tributación internacional" />
      <FormField
        label="Trabajo actual"
        id="trabajo"
        field="trabajo_actual"
        className="sm:col-span-2"
        placeholder="Ej. Socia en Cedeño & Asociados"
      />
      <FormField label="Número de licencia / matrícula" id="licencia" field="numero_licencia" />
      <FormField label="Entidad emisora" id="entidad" field="entidad_emisora" />
      <div className="sm:col-span-2"><ApplicationUpload name="cv" label="Hoja de vida (PDF)" accept="PDF" maxMb={10} /></div>
      <div><ApplicationUpload name="credencial" label="Credencial profesional" accept="PDF, JPG o PNG" maxMb={10} /></div>
      <div><ApplicationUpload name="foto" label="Foto de perfil" accept="JPG o PNG" maxMb={5} /></div>
    </div>
  )
}

function PasoAtencion() {
  const { draft, update, updateDays, fieldErrors } = useApplicationDraft()
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label htmlFor="como-llego">¿Cómo llegaste a SAFE?</Label>
        <Select value={draft.como_llego_safe} onValueChange={(value) => update('como_llego_safe', value)}>
          <SelectTrigger id="como-llego" className="mt-1.5"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Redes sociales">Redes sociales</SelectItem>
            <SelectItem value="Referido">Referido por un colega</SelectItem>
            <SelectItem value="Empresa cliente">A través de una empresa cliente</SelectItem>
            <SelectItem value="Otro">Otro</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="descripcion">Descripción profesional</Label>
        <Textarea
          id="descripcion"
          className="mt-1.5"
          rows={3}
          placeholder="Cuéntanos sobre tu experiencia y enfoque de trabajo"
          value={draft.descripcion_profesional}
          onChange={(event) => update('descripcion_profesional', event.target.value)}
          aria-invalid={Boolean(fieldErrors.descripcion_profesional)}
          aria-describedby={fieldErrors.descripcion_profesional ? 'descripcion-error' : undefined}
        />
        {fieldErrors.descripcion_profesional?.[0] && <p id="descripcion-error" className="mt-1 text-sm text-red-700">{fieldErrors.descripcion_profesional[0]}</p>}
      </div>
      <div>
        <Label htmlFor="modalidad">Modalidad de atención</Label>
        <Select value={draft.modalidad_atencion} onValueChange={(value) => update('modalidad_atencion', value as DraftValues['modalidad_atencion'])}>
          <SelectTrigger id="modalidad" className="mt-1.5"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="VIRTUAL">Virtual</SelectItem>
            <SelectItem value="PRESENCIAL">Presencial</SelectItem>
            <SelectItem value="AMBAS">Virtual y presencial</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <FormField label="Tarifa referencial por hora (USD)" id="tarifa" field="tarifa_referencial" type="number" placeholder="Ej. 45" />
      <div className="sm:col-span-2">
        <Label>Días disponibles</Label>
        <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-3">
          {dias.map((day, index) => {
            const number = index + 1
            return (
              <div key={day} className="flex items-center gap-2">
                <Checkbox
                  id={`dia-${day}`}
                  checked={draft.dias_disponibles.includes(number)}
                  onCheckedChange={(checked) => updateDays(number, checked === true)}
                />
                <Label htmlFor={`dia-${day}`} className="text-sm font-normal text-ink-700">{day}</Label>
              </div>
            )
          })}
        </div>
      </div>
      <FormField label="Horario desde" id="horario-desde" field="hora_inicio_referencial" type="time" />
      <FormField label="Horario hasta" id="horario-hasta" field="hora_fin_referencial" type="time" />
    </div>
  )
}

function ResumenGrupo({
  titulo,
  filas,
  paso,
  onEditar,
}: {
  titulo: string
  filas: Array<[string, string]>
  paso: number
  onEditar: (paso: number) => void
}) {
  return (
    <section className="surface-card p-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-ink-900">{titulo}</h3>
        <Button type="button" variant="outline" size="sm" onClick={() => onEditar(paso)}>Editar {titulo.toLowerCase()}</Button>
      </div>
      <dl className="mt-3 grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
        {filas.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</dt>
            <dd className="mt-0.5 break-words text-ink-900">{value || 'No registrado'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function PasoConfirmacion({ onEnviar, enviando, onIrPrivacidad, onEditar }: {
  onEnviar: () => void
  enviando: boolean
  onIrPrivacidad?: () => void
  onEditar: (paso: number) => void
}) {
  const { draft, update, fieldErrors } = useApplicationDraft()
  const acepta = draft.acepta_validacion && draft.acepta_terminos
  const consentimientoError = fieldErrors.acepta_terminos?.[0] ?? fieldErrors.acepta_validacion?.[0]
  function setAceptacion(checked: boolean) {
    update('acepta_validacion', checked)
    update('acepta_terminos', checked)
  }
  const days = draft.dias_disponibles.map((day) => dias[day - 1]).join(', ')

  return (
    <div className="space-y-6 text-center">
      <span className="animate-safe-pop-in mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-soft text-emerald-deep">
        <CheckCircle2 className="h-8 w-8" />
      </span>
      <h2 className="section-title">Tu postulación está lista para enviarse</h2>
      <p className="mx-auto max-w-xl text-sm text-ink-700">
        Antes de enviar, revisa que la información de los pasos anteriores sea correcta. Una vez enviada, el
        Administrador de SAFE revisará y validará tu perfil.
      </p>

      <div className="space-y-3">
        <ResumenGrupo titulo="Datos personales" paso={0} onEditar={onEditar} filas={[
          ['Nombres', `${draft.nombres} ${draft.apellidos}`.trim()], ['Correo electrónico', draft.correo],
          ['Teléfono', draft.telefono], ['País y ciudad', [draft.pais, draft.ciudad].filter(Boolean).join(' · ')],
        ]} />
        <ResumenGrupo titulo="Perfil profesional" paso={1} onEditar={onEditar} filas={[
          ['Área de especialización', draft.area_especializacion], ['Especialidad principal', draft.especialidad_principal],
          ['Trabajo actual', draft.trabajo_actual], ['Licencia o matrícula', draft.numero_licencia],
          ['Entidad emisora', draft.entidad_emisora], ['Hoja de vida', draft.cv?.name ?? 'No adjunta'],
          ['Credencial', draft.credencial?.name ?? 'No adjunta'], ['Foto de perfil', draft.foto?.name ?? 'No adjunta'],
        ]} />
        <ResumenGrupo titulo="Atención y disponibilidad" paso={2} onEditar={onEditar} filas={[
          ['Descripción profesional', draft.descripcion_profesional], ['Modalidad', draft.modalidad_atencion],
          ['Tarifa referencial', draft.tarifa_referencial ? `$${draft.tarifa_referencial} por hora` : 'No registrada'],
          ['Días disponibles', days || 'No registrados'],
          ['Horario', draft.hora_inicio_referencial && draft.hora_fin_referencial ? `${draft.hora_inicio_referencial} a ${draft.hora_fin_referencial}` : 'No registrado'],
          ['Cómo llegaste a SAFE', draft.como_llego_safe],
        ]} />
      </div>

      <div className="mx-auto grid max-w-xl gap-3 text-left sm:grid-cols-2">
        <div className="surface-card p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)]">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-navy-100 text-navy-700"><ShieldCheck className="h-4.5 w-4.5" /></span>
          <p className="mt-3 text-sm font-semibold text-ink-900">1. Revisión</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-700">El equipo de Administración de SAFE revisa tus datos, licencia y hoja de vida.</p>
        </div>
        <div className="surface-card p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)]">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-navy-100 text-navy-700"><Mail className="h-4 w-4" /></span>
          <p className="mt-3 text-sm font-semibold text-ink-900">2. Notificación</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
            Si tu perfil es validado, recibirás un enlace seguro para activar tu cuenta y elegir una contraseña. Si no
            cumple los requisitos, te enviaremos un correo con el motivo del rechazo.
          </p>
        </div>
      </div>

      <p className="mx-auto max-w-xl rounded-lg bg-amber-soft px-4 py-3 text-[13px] leading-relaxed text-amber-deep">
        Verifica cuidadosamente tu información antes de enviar tu postulación: una vez enviada no podrás editarla
        hasta recibir una respuesta.
      </p>

      <div className="mx-auto max-w-xl">
        <div className="flex items-start gap-2.5 text-left">
          <Checkbox
            id="postulacion-acepto"
            checked={acepta}
            onCheckedChange={(value) => setAceptacion(value === true)}
            className="mt-0.5"
            aria-invalid={Boolean(consentimientoError)}
            aria-describedby={consentimientoError ? 'postulacion-acepto-error' : undefined}
          />
          <Label htmlFor="postulacion-acepto" className="text-sm font-normal leading-relaxed text-ink-700">
            He leído y acepto la{' '}
            <button type="button" onClick={onIrPrivacidad} className="font-semibold text-navy-500 hover:text-navy-600 hover:underline">
              Política de Privacidad
            </button>{' '}
            y autorizo el tratamiento de mis datos personales y de mis documentos para fines de validación profesional.
          </Label>
        </div>
        {consentimientoError && <p id="postulacion-acepto-error" className="mt-2 text-left text-sm text-red-700">{consentimientoError}</p>}
      </div>

      <Button size="lg" className="hover:scale-[1.01]" disabled={enviando} onClick={onEnviar}>
        {enviando ? 'Enviando postulación…' : 'Enviar postulación'}
      </Button>
    </div>
  )
}

function PasoEnviado({ onVolver, estado }: {
  onVolver: () => void
  estado: ProfessionalApplicationResponse['estado']
}) {
  const title = estado === 'APROBADA'
    ? 'Tu postulación ya fue aprobada'
    : estado === 'EN_REVISION'
      ? 'Tu postulación está en revisión'
      : '¡Postulación enviada!'
  const description = estado === 'APROBADA'
    ? 'El equipo de SAFE ya validó tu perfil profesional.'
    : estado === 'EN_REVISION'
      ? 'El equipo de SAFE ya está revisando los datos y documentos que enviaste.'
      : 'Recibimos tu información. El equipo de SAFE la revisará y te escribirá al correo que registraste con el resultado.'
  return (
    <div className="animate-safe-fade-up space-y-5 py-6 text-center">
      <span className="animate-safe-pop-in mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-soft text-emerald-deep">
        <CheckCircle2 className="h-10 w-10" />
      </span>
      <h2 className="font-display text-2xl font-semibold text-ink-900">{title}</h2>
      <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-700">{description}</p>
      <Button size="lg" variant="outline" onClick={onVolver}>Volver al inicio</Button>
    </div>
  )
}

export function PostulacionPage({
  onVolver,
  onIrPrivacidad,
}: {
  onVolver?: () => void
  onIrPrivacidad?: () => void
}) {
  const { draft, paso, setPaso, fieldErrors, setFieldErrors, resetDraft } = useApplicationDraft()
  const [enviado, setEnviado] = useState(false)
  const [estadoEnviado, setEstadoEnviado] = useState<ProfessionalApplicationResponse['estado']>('PENDIENTE')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const firstField = Object.keys(fieldErrors).find((field) => pasoDeCampo(field) === paso)
    if (firstField) window.requestAnimationFrame(() => document.getElementById(FIELD_ID[firstField] ?? firstField)?.focus())
  }, [fieldErrors, paso])

  function advanceStep() {
    const validationErrors = validationErrorsForStep(paso, draft)
    const stepFields = Object.keys(FIELD_STEP).filter((field) => FIELD_STEP[field] === paso)
    setFieldErrors((current) => {
      const remaining = Object.fromEntries(Object.entries(current).filter(([field]) => !stepFields.includes(field)))
      return { ...remaining, ...validationErrors }
    })
    if (Object.keys(validationErrors).length > 0) {
      setError('Completa los campos marcados antes de continuar.')
      const first = Object.keys(validationErrors)[0]
      window.requestAnimationFrame(() => document.getElementById(FIELD_ID[first] ?? first)?.focus())
      return
    }
    setError(null)
    setPaso((current) => Math.min(pasos.length - 1, current + 1))
  }

  function editStep(step: number) {
    setError(null)
    setPaso(step)
  }

  function goBackStep() {
    setError(null)
    setPaso((current) => Math.max(0, current - 1))
  }

  async function sendApplication() {
    if (!draft.cv) {
      setFieldErrors((current) => ({ ...current, cv: ['Adjunta tu hoja de vida en PDF.'] }))
      setError('Adjunta tu hoja de vida en PDF para enviar la postulación.')
      setPaso(1)
      return
    }
    if (!draft.acepta_validacion || !draft.acepta_terminos) {
      setFieldErrors((current) => ({
        ...current,
        acepta_terminos: ['Acepta la política y el tratamiento de tus datos para enviar la postulación.'],
      }))
      setError('Confirma que aceptas la política de privacidad para continuar.')
      return
    }
    setError(null)
    setEnviando(true)
    const { cv, credencial, foto, ...payload } = draft
    try {
      const response = await submitProfessionalApplication(payload, { cv, credencial, foto })
      resetDraft()
      setEstadoEnviado(response.estado)
      setEnviado(true)
    } catch (cause) {
      if (cause instanceof ApiRequestError) {
        const errors = cause.fieldErrors ?? {}
        setFieldErrors(errors)
        const errorStep = Object.keys(errors).map((field) => pasoDeCampo(field)).find((step) => step !== undefined)
        if (errorStep !== undefined) setPaso(errorStep)
        setError(cause.message)
      } else {
        setError(cause instanceof Error
          ? cause.message
          : 'No pudimos enviar la postulación. Revisa tu conexión e intenta nuevamente.')
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
      <section className="relative w-full overflow-hidden bg-white">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[620px] bg-[radial-gradient(100%_80%_at_50%_-10%,var(--color-navy-100)_0%,rgba(227,237,247,0.5)_35%,rgba(227,237,247,0)_75%)]" />
        <div className="animate-safe-drift-a pointer-events-none absolute -left-24 top-10 hidden h-[300px] w-[300px] rounded-full bg-navy-500/[0.06] blur-3xl sm:block" />
        <div className="animate-safe-drift-b pointer-events-none absolute -right-20 top-24 hidden h-[260px] w-[260px] rounded-full bg-emerald-brand/[0.06] blur-3xl sm:block" />

        <div className="relative mx-auto max-w-3xl px-6 py-16 sm:px-8 lg:py-20">
          {!enviado ? (
            <>
              <h1 className="page-title">Postúlate como profesional colaborador</h1>
              <p className="mt-2 max-w-2xl text-sm text-ink-700">
                Completa el siguiente formulario para unirte a la red de profesionales de SAFE. Tu postulación será
                revisada por el equipo de Administración.
              </p>

              <div className="surface-card mt-8 p-6 sm:p-8">
                <Stepper steps={pasos} current={paso} />

                <div className="animate-safe-fade-up mt-8">
                  {error && (Object.keys(fieldErrors).length > 0 || !error.startsWith('Completa los campos marcados')) && (
                    <p role="alert" className="mb-6 rounded-lg bg-red-50 px-4 py-3 text-left text-sm text-red-800">
                      {error}
                    </p>
                  )}
                  {paso === 0 && <PasoDatosPersonales />}
                  {paso === 1 && <PasoPerfilProfesional />}
                  {paso === 2 && <PasoAtencion />}
                  {paso === 3 && (
                    <PasoConfirmacion
                      onEnviar={sendApplication}
                      enviando={enviando}
                      onIrPrivacidad={onIrPrivacidad}
                      onEditar={editStep}
                    />
                  )}
                </div>

                {paso < pasos.length - 1 && (
                  <div className="mt-8 flex items-center justify-between border-t border-line pt-5">
                    <Button variant="outline" onClick={goBackStep} disabled={paso === 0}>
                      Anterior
                    </Button>
                    <Button className="hover:scale-[1.01]" onClick={advanceStep}>
                      {paso === pasos.length - 2 ? 'Revisar y enviar' : 'Siguiente'}
                    </Button>
                  </div>
                )}
                {paso === pasos.length - 1 && (
                  <div className="mt-6 flex items-center justify-start border-t border-line pt-5">
                    <Button variant="outline" onClick={() => { setError(null); setPaso((current) => Math.max(0, current - 1)) }}>
                      Anterior
                    </Button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="surface-card p-6 sm:p-8">
              <PasoEnviado onVolver={() => onVolver?.()} estado={estadoEnviado} />
            </div>
          )}
        </div>
      </section>
  )
}
