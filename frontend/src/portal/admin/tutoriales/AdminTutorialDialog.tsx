import { useId, useRef, useState, type FormEvent } from 'react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { FileVideo2 } from 'lucide-react'
import { resolveVideoPlayback } from '@/portal/tutoriales/videoPlayback'
import { ApiRequestError, type AdminTutorialDto, type AdminTutorialWrite } from '@/api/public'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { formatDuration } from '@/portal/admin/lib/format'

type ModuleOption = { codigo: string; nombre: string; activo: boolean }
type FormState = Omit<AdminTutorialWrite, 'duracion_segundos' | 'orden_visualizacion' | 'url_miniatura'> & {
  url_miniatura: string
  duracion_segundos: string
  orden_visualizacion: string
  codigo_totp: string
}
type Errors = Partial<Record<keyof FormState, string>>

function blankTutorial(defaultModule: string): FormState {
  return {
    modulo: defaultModule,
    titulo: '',
    descripcion: '',
    categoria: 'Primeros pasos',
    audiencia: 'EMPRESA',
    url_video: '',
    url_miniatura: '',
    duracion_segundos: '300',
    estado: 'BORRADOR',
    orden_visualizacion: '0',
    codigo_totp: '',
  }
}

function defaultModuleCode(modules: ModuleOption[]): string {
  return modules.find((module) => module.codigo === 'TUTORIALES')?.codigo
    ?? modules[0]?.codigo
    ?? ''
}

function fromTutorial(tutorial: AdminTutorialDto, defaultModule: string): FormState {
  return {
    ...blankTutorial(tutorial.modulo ?? defaultModule),
    modulo: tutorial.modulo ?? defaultModule,
    titulo: tutorial.titulo,
    descripcion: tutorial.descripcion,
    categoria: tutorial.categoria,
    audiencia: tutorial.audiencia,
    url_video: tutorial.url_video,
    url_miniatura: tutorial.url_miniatura ?? '',
    duracion_segundos: tutorial.duracion_segundos === null ? '' : String(tutorial.duracion_segundos),
    estado: tutorial.estado,
    orden_visualizacion: String(tutorial.orden_visualizacion),
  }
}

function isPrivateAddress(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
    || host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home')
    || host.endsWith('.intranet')) return true
  if (host.includes(':')) return host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')
  const octets = host.split('.').map(Number)
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const [first, second] = octets
  return first === 0 || first === 10 || first === 127 || (first === 169 && second === 254)
    || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168)
}

function validPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && Boolean(url.hostname)
      && !url.username && !url.password && !isPrivateAddress(url.hostname)
      // Misma regla que el reproductor del portal: lo que allí no se abre, aquí no se guarda.
      && resolveVideoPlayback(value) !== null
  } catch {
    return false
  }
}

/** Cómo verá el video la audiencia: lo mismo que decide `VideoModal` en el portal. */
function playbackHint(value: string): string {
  if (!value.trim()) return 'Enlace HTTPS público a YouTube, Vimeo o un archivo de video (.mp4, .webm…).'
  const playback = resolveVideoPlayback(value)
  if (!playback) return 'Usa un enlace HTTPS público válido.'
  if (playback.kind === 'embed') return `Se reproducirá con el reproductor de ${playback.provider} dentro de SAFE.`
  if (playback.kind === 'file') return 'Se reproducirá como archivo de video dentro de SAFE.'
  return 'Este enlace no se puede reproducir dentro de SAFE: se mostrará un botón para abrirlo en otra pestaña.'
}

function messageFor(error: unknown): string {
  return error instanceof ApiRequestError || error instanceof Error
    ? error.message
    : 'No pudimos guardar el tutorial. Intenta nuevamente.'
}

export function AdminTutorialDialog({
  tutorial,
  modules,
  open,
  onClose,
  onSave,
}: {
  tutorial: AdminTutorialDto | null
  modules: ModuleOption[]
  open: boolean
  onClose: () => void
  onSave: (tutorial: AdminTutorialWrite, totpCode: string) => Promise<void>
}) {
  const [form, setForm] = useState<FormState>(() => blankTutorial(modules[0]?.codigo ?? ''))
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const baseId = useId().replace(/:/g, '')
  const defaultModule = defaultModuleCode(modules)

  // Reinicia el formulario al abrir, al cambiar de tutorial o cuando cambia el módulo por
  // defecto con el diálogo abierto (antes: efecto con [defaultModule, open, tutorial]).
  // El valor inicial `null` fuerza el reinicio en el primer render si se monta abierto.
  const [prevReset, setPrevReset] = useState<{ open: boolean; tutorial: AdminTutorialDto | null; defaultModule: string } | null>(null)
  if (!prevReset || prevReset.open !== open || prevReset.tutorial !== tutorial || prevReset.defaultModule !== defaultModule) {
    setPrevReset({ open, tutorial, defaultModule })
    if (open) {
      setForm(tutorial ? fromTutorial(tutorial, defaultModule) : blankTutorial(defaultModule))
      setErrors({})
      setError('')
      setSaving(false)
    }
  }

  const idFor = (field: string) => `${baseId}-${field}`
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }))
  }
  const errorFor = (field: keyof FormState) => errors[field]
    ? <p id={`${idFor(field)}-error`} role="alert">{errors[field]}</p>
    : null

  const validate = (): AdminTutorialWrite | null => {
    const next: Errors = {}
    const title = form.titulo.trim()
    if (!title) next.titulo = 'El título es obligatorio.'
    if (title.length > 180) next.titulo = 'El título no puede superar 180 caracteres.'
    if (!modules.some((module) => module.codigo === form.modulo)) next.modulo = 'Selecciona un módulo activo.'
    if (!form.categoria.trim() || form.categoria.trim().length > 80) next.categoria = 'La categoría debe tener entre 1 y 80 caracteres.'
    if (!validPublicHttpsUrl(form.url_video)) next.url_video = 'Usa un enlace HTTPS público válido.'
    if (form.url_miniatura.trim() && !validPublicHttpsUrl(form.url_miniatura)) {
      next.url_miniatura = 'Usa un enlace HTTPS público válido.'
    }
    const duration = form.duracion_segundos.trim() ? Number(form.duracion_segundos) : null
    if (duration !== null && (!Number.isSafeInteger(duration) || duration < 0)) {
      next.duracion_segundos = 'La duración debe ser un número entero igual o mayor a cero.'
    }
    const order = Number(form.orden_visualizacion)
    if (!Number.isSafeInteger(order) || order < 0) next.orden_visualizacion = 'El orden debe ser un entero igual o mayor a cero.'
    if (!/^\d{6,8}$/.test(form.codigo_totp)) next.codigo_totp = 'Ingresa un código de 6 a 8 dígitos.'
    setErrors(next)
    const first = Object.keys(next)[0] as keyof FormState | undefined
    if (first) requestAnimationFrame(() => document.getElementById(idFor(first))?.focus())
    if (Object.keys(next).length) return null
    return {
      modulo: form.modulo,
      titulo: title,
      descripcion: form.descripcion.trim(),
      categoria: form.categoria.trim(),
      audiencia: form.audiencia,
      url_video: form.url_video.trim(),
      url_miniatura: form.url_miniatura.trim() || null,
      duracion_segundos: duration,
      estado: form.estado,
      orden_visualizacion: order,
    }
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current || saving) return
    const payload = validate()
    if (!payload) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      await onSave(payload, form.codigo_totp)
      onClose()
      savingRef.current = false
    } catch (saveError) {
      setError(messageFor(saveError))
      savingRef.current = false
      setSaving(false)
    }
  }

  const requestClose = () => { if (!saving) onClose() }
  const fieldErrorDescription = (field: keyof FormState) => errorFor(field)
    ? `${idFor(field)}-error`
    : undefined

  return <AdminDialog
    open={open}
    title={tutorial ? `Editar ${tutorial.titulo}` : 'Subir tutorial'}
    description="Administra el enlace del video y el público que puede verlo. Se requiere confirmar con tu código de autenticación."
    onClose={requestClose}
    wide
    footer={<>
      <AdminButton onClick={requestClose} disabled={saving}>Cancelar</AdminButton>
      <AdminButton variant="primary" type="submit" form={`${baseId}-form`} disabled={saving || modules.length === 0}>
        {saving ? 'Guardando…' : 'Guardar tutorial'}
      </AdminButton>
    </>}
  >
    <form id={`${baseId}-form`} onSubmit={save}>
      <fieldset disabled={saving}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="form-field md:col-span-2">
            <label htmlFor={idFor('titulo')}>Título</label>
            <input ref={titleRef} id={idFor('titulo')} required maxLength={180} value={form.titulo}
              onChange={(event) => set('titulo', event.target.value)} aria-describedby={fieldErrorDescription('titulo')} />
            {errorFor('titulo')}
          </div>
          <div className="form-field md:col-span-2">
            <label htmlFor={idFor('descripcion')}>Descripción</label>
            <textarea id={idFor('descripcion')} maxLength={10000} rows={3} value={form.descripcion}
              onChange={(event) => set('descripcion', event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor={idFor('modulo')}>Módulo</label>
            <select id={idFor('modulo')} value={form.modulo} onChange={(event) => set('modulo', event.target.value)}>
              <option value="">Selecciona un módulo</option>
              {modules.filter((module) => module.activo).map((module) => <option key={module.codigo} value={module.codigo}>{module.nombre}</option>)}
            </select>
            {errorFor('modulo')}
          </div>
          <div className="form-field">
            <label htmlFor={idFor('categoria')}>Categoría</label>
            <input id={idFor('categoria')} maxLength={80} value={form.categoria}
              onChange={(event) => set('categoria', event.target.value)} aria-describedby={fieldErrorDescription('categoria')} />
            {errorFor('categoria')}
          </div>
          <div className="form-field">
            <div className="flex items-center gap-1.5"><label htmlFor={idFor('audiencia')}>Audiencia</label><AyudaInfo tema="Audiencia" texto="Quién verá el tutorial: empresas, profesionales o ambos." /></div>
            <select id={idFor('audiencia')} value={form.audiencia}
              onChange={(event) => set('audiencia', event.target.value as AdminTutorialWrite['audiencia'])}>
              <option value="EMPRESA">Empresa</option>
              <option value="COLABORADOR">Colaborador</option>
              <option value="TODOS">Todos</option>
            </select>
          </div>
          <div className="form-field">
            <div className="flex items-center gap-1.5"><label htmlFor={idFor('estado')}>Estado</label><AyudaInfo tema="Estado" texto="Borrador: solo lo ves tú. Publicado: visible para su audiencia. Oculto: deja de mostrarse sin borrarse." /></div>
            <select id={idFor('estado')} value={form.estado}
              onChange={(event) => set('estado', event.target.value as AdminTutorialWrite['estado'])}>
              <option value="BORRADOR">Borrador</option>
              <option value="PUBLICADO">Publicado</option>
              <option value="OCULTO">Oculto</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={idFor('duracion_segundos')}>Duración estimada (segundos)</label>
            <input id={idFor('duracion_segundos')} type="number" min="0" step="1" value={form.duracion_segundos}
              onChange={(event) => set('duracion_segundos', event.target.value)} aria-describedby={fieldErrorDescription('duracion_segundos')} />
            {errorFor('duracion_segundos')}
          </div>
          <div className="form-field">
            <div className="flex items-center gap-1.5"><label htmlFor={idFor('orden_visualizacion')}>Orden de visualización</label><AyudaInfo tema="Orden de visualización" texto="Número menor aparece primero dentro de su módulo." /></div>
            <input id={idFor('orden_visualizacion')} type="number" min="0" step="1" value={form.orden_visualizacion}
              onChange={(event) => set('orden_visualizacion', event.target.value)} aria-describedby={fieldErrorDescription('orden_visualizacion')} />
            {errorFor('orden_visualizacion')}
          </div>
          <div className="form-field md:col-span-2">
            <div className="flex items-center gap-1.5"><label htmlFor={idFor('url_video')}>Enlace HTTPS del video</label><AyudaInfo tema="Enlace del video" texto="Enlace HTTPS a YouTube, Vimeo o tu almacenamiento. No se aceptan archivos locales." /></div>
            <input id={idFor('url_video')} type="url" inputMode="url" autoComplete="url" required
              placeholder="https://media.ejemplo.com/tutorial.mp4" value={form.url_video}
              onChange={(event) => set('url_video', event.target.value)} aria-describedby={fieldErrorDescription('url_video')} />
            <small aria-live="polite">{playbackHint(form.url_video)}</small>
            {errorFor('url_video')}
          </div>
          <div className="form-field md:col-span-2">
            <label htmlFor={idFor('url_miniatura')}>Enlace HTTPS de miniatura (opcional)</label>
            <input id={idFor('url_miniatura')} type="url" inputMode="url" autoComplete="url"
              placeholder="https://media.ejemplo.com/miniatura.jpg" value={form.url_miniatura}
              onChange={(event) => set('url_miniatura', event.target.value)} aria-describedby={fieldErrorDescription('url_miniatura')} />
            {errorFor('url_miniatura')}
          </div>
          <div className="form-field md:col-span-2">
            <label htmlFor={idFor('codigo_totp')}>Código de autenticación</label>
            <input id={idFor('codigo_totp')} required inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6,8}" maxLength={8} value={form.codigo_totp}
              onChange={(event) => set('codigo_totp', event.target.value)} aria-describedby={fieldErrorDescription('codigo_totp')} />
            {errorFor('codigo_totp')}
          </div>
        </div>
      </fieldset>
      {error ? <p role="alert" className="mt-4">{error}</p> : null}
    </form>
    <section className="drawer-section" aria-label="Vista previa del tutorial">
      <h3>Vista previa</h3>
      <div className="flex items-start gap-3.5">
        <span className="grid h-20 w-32 shrink-0 place-items-center rounded-md bg-surface text-ink-500">
          <FileVideo2 aria-hidden="true" size={22} />
        </span>
        <div className="min-w-0">
          <strong>{form.titulo || 'Título del tutorial'}</strong>
          <p>{form.descripcion || 'La descripción aparecerá aquí.'}</p>
          <small>{formatDuration(Number(form.duracion_segundos) || 0)} · {form.categoria || 'Sin categoría'}</small>
        </div>
      </div>
    </section>
  </AdminDialog>
}
