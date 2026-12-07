import { useEffect, useId, useState, type FormEvent } from 'react'
import { BadgeCheck, Bell, CheckCircle2, FileText, Lightbulb, Lock, Moon, PencilLine, ShieldCheck, SlidersHorizontal, Sun, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/auth/AuthContext'
import { changePassword, getAccountPreferences, updateAccountPreferences, type PreferencePatch, type UserPreferences } from '@/api/public'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { EncabezadoSeccion } from '@/portal/components/EncabezadoSeccion'
import { IndiceSecciones, type SeccionIndice } from '@/portal/components/IndiceSecciones'
import { usePortalData } from '@/portal/PortalDataContext'
import { useTemaPreferencia } from '@/portal/configuracion/useTemaPreferencia'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { DOCUMENTOS_LEGALES } from '@/portal/configuracion/catalogo'
import { AdminMfaEnrollmentScreen } from './AdminMfaEnrollmentScreen'
import { AdminMfaSettings } from './AdminMfaSettings'

type PasswordForm = { actual: string; nueva: string; confirma: string }
const FRECUENCIAS: { value: UserPreferences['frecuencia_resumen']; label: string }[] = [
  { value: 'NINGUNA', label: 'Ninguna' }, { value: 'SEMANAL', label: 'Semanal' }, { value: 'MENSUAL', label: 'Mensual' },
]
const NOTIFICACIONES: { key: 'notificaciones_internas' | 'notificaciones_correo'; label: string; description: string }[] = [
  { key: 'notificaciones_internas', label: 'Notificaciones internas', description: 'La campana muestra alertas de seguridad; avisos de postulaciones o incidencias todavía no se generan.' },
  { key: 'notificaciones_correo', label: 'Notificaciones por correo', description: 'El envío de avisos administrativos de postulaciones o incidencias por correo todavía no está disponible.' },
]
const SECCIONES: SeccionIndice[] = [
  { id: 'adm-cuenta', etiqueta: 'Cuenta', icono: UserRound },
  { id: 'adm-seguridad', etiqueta: 'Seguridad', icono: Lock },
  { id: 'adm-notificaciones', etiqueta: 'Notificaciones', icono: Bell },
  { id: 'adm-preferencias', etiqueta: 'Preferencias', icono: SlidersHorizontal },
  { id: 'adm-privacidad', etiqueta: 'Privacidad y legal', icono: FileText },
]
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

function SwitchRow({ title, description, value, disabled, onChange }: { title: string; description: string; value: boolean; disabled: boolean; onChange: () => void }) {
  return <li className="flex items-center justify-between gap-4 py-3.5"><div className="min-w-0"><p className="text-[13.5px] font-semibold text-ink-900">{title}</p><p className="mt-0.5 text-[12.5px] text-ink-500">{description}</p></div><Switch checked={value} disabled={disabled} onCheckedChange={onChange} label={title} /></li>
}

export function AdminSettingsScreen() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const baseId = useId().replace(/:/g, '')
  const [preferences, setPreferences] = useState<UserPreferences | null>(null)
  const [loadingPreferences, setLoadingPreferences] = useState(true)
  const [preferencesError, setPreferencesError] = useState<string | null>(null)
  const [preferencesErrorKind, setPreferencesErrorKind] = useState<'load' | 'save' | null>(null)
  const [failedPreferencePatch, setFailedPreferencePatch] = useState<PreferencePatch | null>(null)
  const [savingPreference, setSavingPreference] = useState<keyof UserPreferences | null>(null)
  const [preferencesSaved, setPreferencesSaved] = useState(false)
  const [pwd, setPwd] = useState<PasswordForm>({ actual: '', nueva: '', confirma: '' })
  const [pwdSaving, setPwdSaving] = useState(false)
  const [pwdError, setPwdError] = useState<string | null>(null)
  const [pwdValidation, setPwdValidation] = useState<string | null>(null)
  const [documentoAbierto, setDocumentoAbierto] = useState<string | null>(null)
  const [tema, setTema] = useTemaPreferencia()
  const { actualizarPreferencia } = usePortalData()

  function loadPreferences() {
    setLoadingPreferences(true)
    setPreferencesError(null)
    setPreferencesErrorKind(null)
    getAccountPreferences()
      .then(setPreferences)
      .catch((error: unknown) => {
        setPreferencesError(errorMessage(error, 'No pudimos cargar tus preferencias.'))
        setPreferencesErrorKind('load')
      })
      .finally(() => setLoadingPreferences(false))
  }
  useEffect(() => {
    if (!user?.mfaHabilitado) return
    let active = true
    getAccountPreferences()
      .then((value) => { if (active) setPreferences(value) })
      .catch((error: unknown) => {
        if (active) {
          setPreferencesError(errorMessage(error, 'No pudimos cargar tus preferencias.'))
          setPreferencesErrorKind('load')
        }
      })
      .finally(() => { if (active) setLoadingPreferences(false) })
    return () => { active = false }
  }, [user?.userId, user?.mfaHabilitado])

  if (!user) return null
  if (!user.mfaHabilitado) return <AdminMfaEnrollmentScreen />

  async function updatePreference<K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) {
    await savePreferencePatch({ [key]: value })
  }

  async function savePreferencePatch(patch: PreferencePatch) {
    if (!preferences || savingPreference) return
    const previous = preferences
    const key = Object.keys(patch)[0] as keyof UserPreferences
    setPreferences({ ...previous, ...patch })
    setSavingPreference(key)
    setPreferencesError(null)
    setPreferencesErrorKind(null)
    setPreferencesSaved(false)
    try {
      const saved = await updateAccountPreferences(patch)
      setPreferences(saved)
      // Las ayudas (i) del portal se encienden o apagan sin recargar.
      if ('modo_guiado' in patch) actualizarPreferencia?.('modoGuiado', saved.modo_guiado)
      setFailedPreferencePatch(null)
      setPreferencesSaved(true)
    } catch (error) {
      setPreferences(previous)
      setPreferencesError(errorMessage(error, 'No pudimos guardar esta preferencia.'))
      setPreferencesErrorKind('save')
      setFailedPreferencePatch(patch)
    } finally { setSavingPreference(null) }
  }

  function retryPreferences() {
    if (preferencesErrorKind === 'save' && failedPreferencePatch) {
      void savePreferencePatch(failedPreferencePatch)
      return
    }
    loadPreferences()
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPwdError(null)
    setPwdValidation(null)
    if (!pwd.actual || !pwd.nueva || pwd.nueva.length < 12 || pwd.nueva !== pwd.confirma) {
      setPwdValidation(pwd.nueva.length < 12 ? 'La contraseña nueva debe tener al menos 12 caracteres.' : pwd.nueva !== pwd.confirma ? 'Las contraseñas no coinciden.' : 'Completa los campos de contraseña.')
      const firstInvalidId = !pwd.actual ? `${baseId}-pwd-current` : (!pwd.nueva || pwd.nueva.length < 12) ? `${baseId}-pwd-new` : `${baseId}-pwd-confirm`
      document.getElementById(firstInvalidId)?.focus()
      return
    }
    setPwdSaving(true)
    try {
      await changePassword(pwd.actual, pwd.nueva)
      await logout({ redirectTo: '/login?password_changed=1' })
    } catch (error) { setPwdError(errorMessage(error, 'No pudimos cambiar la contraseña.')) }
    finally { setPwdSaving(false) }
  }

  const iniciales = `${user.nombres.trim().charAt(0)}${user.apellidos.trim().charAt(0)}`.toUpperCase()
  const cargandoPreferencias = loadingPreferences ? <p role="status" className="mt-4 text-[13px] text-ink-700">Cargando tus preferencias…</p> : null

  return <>
    <AdminPageHeader title="Configuración" description="Administra tu cuenta, seguridad, notificaciones y preferencias." />
    <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
      <IndiceSecciones secciones={SECCIONES} etiqueta="Secciones de configuración" />
      <div className="flex min-w-0 flex-col gap-4.5">
        <AdminCard id="adm-cuenta" className="scroll-mt-24 p-5" role="region" aria-labelledby="adm-cuenta-titulo">
          <div className="flex flex-wrap items-center gap-4">
            <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-navy-500 to-navy-700 text-[18px] font-bold text-white">{iniciales}</span>
            <div className="min-w-[12rem] flex-1">
              <h2 id="adm-cuenta-titulo" className="sr-only">Cuenta</h2>
              <p className="text-[18px] font-bold leading-tight text-ink-900"><span>{user.nombres}</span> <span>{user.apellidos}</span></p>
              <p className="mt-0.5 break-all text-[13.5px] text-ink-700">{user.correo}</p>
              <p className="mt-1.5 flex flex-wrap gap-1.5">
                <span className="admin-status-badge admin-status-badge--info"><BadgeCheck aria-hidden="true" size={13} />Administrador SAFE</span>
                <span className="admin-status-badge admin-status-badge--success"><ShieldCheck aria-hidden="true" size={13} />Verificación en dos pasos activa</span>
              </p>
            </div>
            <AdminButton variant="secondary" onClick={() => navigate('/app/configuracion/cuenta')}><PencilLine aria-hidden="true" size={15} />Editar cuenta</AdminButton>
          </div>
        </AdminCard>

        <AdminCard id="adm-seguridad" className="scroll-mt-24 p-5" role="region" aria-labelledby="adm-seguridad-titulo">
          <EncabezadoSeccion id="adm-seguridad-titulo" icono={Lock} titulo="Seguridad" detalle="Protege el acceso a tu cuenta administrativa." />
          <div className="mt-4 rounded-xl border border-line p-4"><AdminMfaSettings enabled={user.mfaHabilitado} /></div>
          <form className="mt-4 rounded-xl border border-line p-4" onSubmit={(event) => void submitPassword(event)}>
            <h3 className="text-[14px] font-semibold text-ink-900">Cambiar contraseña</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-500">Al menos 12 caracteres. Al cambiarla se cerrará tu sesión.</p>
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="form-field"><label htmlFor={`${baseId}-pwd-current`}>Contraseña actual</label><input id={`${baseId}-pwd-current`} type="password" autoComplete="current-password" value={pwd.actual} aria-invalid={Boolean(pwdValidation && !pwd.actual)} aria-describedby={pwdValidation && !pwd.actual ? `${baseId}-pwd-validation` : undefined} onChange={(e) => setPwd({ ...pwd, actual: e.target.value })} /></div>
              <div className="form-field"><label htmlFor={`${baseId}-pwd-new`}>Contraseña nueva</label><input id={`${baseId}-pwd-new`} type="password" autoComplete="new-password" value={pwd.nueva} aria-invalid={Boolean(pwdValidation && (!pwd.nueva || pwd.nueva.length < 12))} aria-describedby={pwdValidation && (!pwd.nueva || pwd.nueva.length < 12) ? `${baseId}-pwd-validation` : undefined} onChange={(e) => setPwd({ ...pwd, nueva: e.target.value })} /></div>
              <div className="form-field"><label htmlFor={`${baseId}-pwd-confirm`}>Confirma contraseña nueva</label><input id={`${baseId}-pwd-confirm`} type="password" autoComplete="new-password" value={pwd.confirma} aria-invalid={Boolean(pwdValidation && pwd.nueva !== pwd.confirma)} aria-describedby={pwdValidation && pwd.nueva !== pwd.confirma ? `${baseId}-pwd-validation` : undefined} onChange={(e) => setPwd({ ...pwd, confirma: e.target.value })} /></div>
            </div>
            {pwdValidation && <p id={`${baseId}-pwd-validation`} role="alert" className="mt-2 text-[13px] font-semibold text-[var(--admin-danger-text)]">{pwdValidation}</p>}{pwdError && <p role="alert" className="mt-2 text-[13px] font-semibold text-[var(--admin-danger-text)]">{pwdError}</p>}
            <AdminButton type="submit" variant="primary" disabled={pwdSaving} className="mt-3">{pwdSaving ? 'Actualizando…' : 'Cambiar contraseña'}</AdminButton>
          </form>
        </AdminCard>

        <AdminCard id="adm-notificaciones" className="scroll-mt-24 p-5" role="region" aria-labelledby="adm-notificaciones-titulo">
          <EncabezadoSeccion id="adm-notificaciones-titulo" icono={Bell} titulo="Notificaciones" detalle="Configura preferencias para los avisos administrativos disponibles más adelante." />
          <p className="mt-3 rounded-lg border border-line bg-surface/60 p-3 text-[12.5px] text-ink-700">
            Por ahora, la campana muestra alertas de seguridad. Los avisos por postulaciones o incidencias aún no se generan; estas preferencias quedan guardadas para cuando estén disponibles.
          </p>
          {cargandoPreferencias}
          {preferencesError && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-danger-soft px-3.5 py-2.5 text-[13px] text-ink-900"><span>{preferencesError}</span><AdminButton variant="secondary" onClick={retryPreferences}>Reintentar</AdminButton></div>}
          {preferencesSaved && <p role="status" className="mt-3 flex items-center gap-2 text-[13px] text-ink-700"><CheckCircle2 aria-hidden="true" size={16} />Preferencia guardada.</p>}
          {preferences && !loadingPreferences && <>
            <ul className="mt-2 divide-y divide-line">
              {NOTIFICACIONES.map(({ key, label, description }) => <SwitchRow key={key} title={label} description={description} value={preferences[key]} disabled={savingPreference !== null} onChange={() => void updatePreference(key, !preferences[key])} />)}
            </ul>
            <div className="form-field mt-2 max-w-sm border-0 p-0"><label htmlFor={`${baseId}-frequency`}>Frecuencia del resumen</label><select id={`${baseId}-frequency`} value={preferences.frecuencia_resumen} disabled={savingPreference !== null} onChange={(event) => void updatePreference('frecuencia_resumen', event.target.value as UserPreferences['frecuencia_resumen'])}>{FRECUENCIAS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
          </>}
        </AdminCard>

        <AdminCard id="adm-preferencias" className="scroll-mt-24 p-5" role="region" aria-labelledby="adm-preferencias-titulo">
          <EncabezadoSeccion id="adm-preferencias-titulo" icono={SlidersHorizontal} titulo="Preferencias" detalle="Cómo se ve y se comporta SAFE para ti." />
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-line p-4">
              <p className="text-[13.5px] font-semibold text-ink-900" id={`${baseId}-tema`}>Tema</p>
              <div role="radiogroup" aria-labelledby={`${baseId}-tema`} className="mt-2.5 grid grid-cols-2 gap-2">
                {([{ valor: 'claro', etiqueta: 'Claro', icono: Sun }, { valor: 'oscuro', etiqueta: 'Oscuro', icono: Moon }] as const).map(({ valor, etiqueta, icono: Icono }) => {
                  const activo = tema === valor
                  return <button key={valor} type="button" role="radio" aria-checked={activo} onClick={() => setTema(valor)} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${activo ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:border-ink-500'}`}><Icono className="size-4" aria-hidden="true" />{etiqueta}</button>
                })}
              </div>
              <p className="mt-2 text-[12px] text-ink-500">Se guarda en este navegador.</p>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-line p-4">
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600"><Lightbulb className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-ink-900">Modo guiado</p>
                <p className="mt-0.5 text-[12.5px] text-ink-500">Muestra ayudas (i) junto a cada dato y campo para entender qué significa.</p>
              </div>
              {preferences && !loadingPreferences ? <Switch checked={preferences.modo_guiado} disabled={savingPreference !== null} onCheckedChange={() => void updatePreference('modo_guiado', !preferences.modo_guiado)} label="Modo guiado" /> : null}
            </div>
          </div>
        </AdminCard>

        <AdminCard id="adm-privacidad" className="scroll-mt-24 overflow-hidden p-0" role="region" aria-labelledby="adm-privacidad-titulo">
          <div className="border-b border-line p-5"><EncabezadoSeccion id="adm-privacidad-titulo" icono={FileText} titulo="Privacidad y legal" detalle="Los documentos que rigen el uso de SAFE." /></div>
          <Accordion type="single" collapsible className="px-5 pb-2" value={documentoAbierto ?? undefined} onValueChange={(v) => setDocumentoAbierto(v || null)}>{DOCUMENTOS_LEGALES.map((doc) => <AccordionItem key={doc.id} value={doc.id}><AccordionTrigger className="text-left text-[13.5px] font-medium text-ink-900">{doc.titulo}</AccordionTrigger><AccordionContent className="text-[13px] text-ink-700"><p>{doc.descripcion}</p>{doc.href && <a href={doc.href} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-[var(--admin-link)] hover:underline">Ver documento completo →</a>}</AccordionContent></AccordionItem>)}</Accordion>
        </AdminCard>
      </div>
    </div>
  </>
}
