import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FileText, Mail, ShieldCheck, Upload, X } from 'lucide-react'
import { ApiRequestError, submitProfessionalApplication } from '@/api/public'
import type { ProfessionalApplicationInput } from '@/api/public'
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

type DraftValues = Required<ProfessionalApplicationInput> & {
  cv: File | null
  credencial: File | null
  foto: File | null
}

type DraftContextValue = {
  draft: DraftValues
  update: (field: keyof DraftValues, value: DraftValues[keyof DraftValues]) => void
  updateDays: (day: number, checked: boolean) => void
}

const INITIAL_DRAFT: DraftValues = {
  nombres: '',
  apellidos: '',
  correo: '',
  telefono: '',
  pais: 'Ecuador',
  ciudad: '',
  area_especializacion: 'Contabilidad y tributación',
  especialidad_principal: '',
  trabajo_actual: '',
  numero_licencia: '',
  entidad_emisora: '',
  como_llego_safe: 'Referido',
  descripcion_profesional: '',
  modalidad_atencion: 'AMBAS',
  tarifa_referencial: '',
  dias_disponibles: [1, 2, 3, 4, 5],
  hora_inicio_referencial: '09:00',
  hora_fin_referencial: '17:00',
  acepta_validacion: false,
  acepta_terminos: false,
  cv: null,
  credencial: null,
  foto: null,
}

const DraftContext = createContext<DraftContextValue | null>(null)

function useApplicationDraft() {
  const value = useContext(DraftContext)
  if (!value) throw new Error('Application form controls must be inside PostulacionPage')
  return value
}

function FormField({
  label,
  id,
  field,
  type = 'text',
  placeholder,
  className,
}: {
  label: string
  id: string
  field: keyof ProfessionalApplicationInput
  type?: string
  placeholder?: string
  className?: string
}) {
  const { draft, update } = useApplicationDraft()
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        placeholder={placeholder}
        value={String(draft[field])}
        onChange={(event) => update(field, event.target.value)}
        className="mt-1.5"
      />
    </div>
  )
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
  const { draft, update } = useApplicationDraft()
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = draft[name]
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
        aria-describedby={`${name}-help${error ? ` ${name}-error` : ''}`}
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
      {error && <p id={`${name}-error`} role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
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
  const { draft, update } = useApplicationDraft()
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="area">Área de especialización</Label>
        <Select value={draft.area_especializacion} onValueChange={(value) => update('area_especializacion', value)}>
          <SelectTrigger id="area" className="mt-1.5"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Contabilidad y tributación">Contabilidad y tributación</SelectItem>
            <SelectItem value="Derecho societario y laboral">Derecho societario y laboral</SelectItem>
            <SelectItem value="Planificación financiera">Planificación financiera</SelectItem>
            <SelectItem value="Auditoría y control">Auditoría y control</SelectItem>
          </SelectContent>
        </Select>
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
  const { draft, update, updateDays } = useApplicationDraft()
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
        />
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

function PasoConfirmacion({ onEnviar, enviando, onIrPrivacidad }: {
  onEnviar: () => void
  enviando: boolean
  onIrPrivacidad?: () => void
}) {
  const { draft, update } = useApplicationDraft()
  const acepta = draft.acepta_validacion && draft.acepta_terminos
  function setAceptacion(checked: boolean) {
    update('acepta_validacion', checked)
    update('acepta_terminos', checked)
  }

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

      <div className="mx-auto flex max-w-xl items-start gap-2.5 text-left">
        <Checkbox
          id="postulacion-acepto"
          checked={acepta}
          onCheckedChange={(value) => setAceptacion(value === true)}
          className="mt-0.5"
        />
        <Label htmlFor="postulacion-acepto" className="text-sm font-normal leading-relaxed text-ink-700">
          He leído y acepto la{' '}
          <button type="button" onClick={onIrPrivacidad} className="font-semibold text-navy-500 hover:text-navy-600 hover:underline">
            Política de Privacidad
          </button>{' '}
          y autorizo el tratamiento de mis datos personales y de mis documentos para fines de validación profesional.
        </Label>
      </div>

      <Button size="lg" className="hover:scale-[1.01]" disabled={!acepta || enviando} onClick={onEnviar}>
        {enviando ? 'Enviando postulación…' : 'Enviar postulación'}
      </Button>
    </div>
  )
}

function PasoEnviado({ onVolver }: { onVolver: () => void }) {
  return (
    <div className="animate-safe-fade-up space-y-5 py-6 text-center">
      <span className="animate-safe-pop-in mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-soft text-emerald-deep">
        <CheckCircle2 className="h-10 w-10" />
      </span>
      <h2 className="font-display text-2xl font-semibold text-ink-900">¡Postulación enviada!</h2>
      <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-700">
        Recibimos tu información. El equipo de SAFE la revisará y te escribirá al correo que registraste con el
        resultado.
      </p>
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
  const [paso, setPaso] = useState(0)
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftValues>(() => ({ ...INITIAL_DRAFT, dias_disponibles: [...INITIAL_DRAFT.dias_disponibles] }))

  const update: DraftContextValue['update'] = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }))
    if (field === 'cv' && value && error?.startsWith('Adjunta tu hoja de vida en PDF')) {
      setError(null)
    }
  }
  const updateDays: DraftContextValue['updateDays'] = (day, checked) => {
    setDraft((current) => ({
      ...current,
      dias_disponibles: checked
        ? [...new Set([...current.dias_disponibles, day])].sort((left, right) => left - right)
        : current.dias_disponibles.filter((currentDay) => currentDay !== day),
    }))
  }

  async function sendApplication() {
    if (!draft.cv) {
      setError('Adjunta tu hoja de vida en PDF para enviar la postulación.')
      setPaso(1)
      return
    }
    setError(null)
    setEnviando(true)
    const { cv, credencial, foto, ...payload } = draft
    try {
      await submitProfessionalApplication(payload, { cv, credencial, foto })
      setEnviado(true)
    } catch (cause) {
      setError(cause instanceof ApiRequestError || cause instanceof Error
        ? cause.message
        : 'No pudimos enviar la postulación. Revisa tu conexión e intenta nuevamente.')
    } finally {
      setEnviando(false)
    }
  }

  const contextValue: DraftContextValue = { draft, update, updateDays }
  return (
    <DraftContext.Provider value={contextValue}>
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
                  {error && (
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
                    />
                  )}
                </div>

                {paso < pasos.length - 1 && (
                  <div className="mt-8 flex items-center justify-between border-t border-line pt-5">
                    <Button variant="outline" onClick={() => setPaso((current) => Math.max(0, current - 1))} disabled={paso === 0}>
                      Anterior
                    </Button>
                    <Button className="hover:scale-[1.01]" onClick={() => setPaso((current) => Math.min(pasos.length - 1, current + 1))}>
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
              <PasoEnviado onVolver={() => onVolver?.()} />
            </div>
          )}
        </div>
      </section>
    </DraftContext.Provider>
  )
}
