import { useEffect, useId, useState, type FormEvent } from 'react'
import { CheckCircle2, Info, KeyRound, Mail, ScrollText, User } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/auth/AuthContext'
import { changePassword, getAccountPreferences, updateAccountPreferences, type PreferencePatch, type UserPreferences } from '@/api/public'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { DOCUMENTOS_LEGALES } from '@/portal/configuracion/catalogo'
import { AdminMfaEnrollmentScreen } from './AdminMfaEnrollmentScreen'
import { AdminMfaSettings } from './AdminMfaSettings'

type PasswordForm = { actual: string; nueva: string; confirma: string }
const FRECUENCIAS: { value: UserPreferences['frecuencia_resumen']; label: string }[] = [
  { value: 'NINGUNA', label: 'Ninguna' }, { value: 'SEMANAL', label: 'Semanal' }, { value: 'MENSUAL', label: 'Mensual' },
]
const PREFERENCES: { key: Exclude<keyof UserPreferences, 'frecuencia_resumen'>; label: string; description: string }[] = [
  { key: 'notificaciones_internas', label: 'Notificaciones internas', description: 'Recibe avisos dentro de SAFE.' },
  { key: 'notificaciones_correo', label: 'Notificaciones por correo', description: 'Recibe avisos en tu correo electrónico.' },
  { key: 'recordatorios_tributarios', label: 'Recordatorios tributarios', description: 'Recibe recordatorios personales de obligaciones tributarias.' },
  { key: 'notificaciones_contacto', label: 'Notificaciones de contacto', description: 'Recibe avisos relacionados con tus datos de contacto.' },
  { key: 'notificaciones_suscripcion', label: 'Notificaciones de suscripción', description: 'Recibe avisos relacionados con tu suscripción.' },
  { key: 'modo_guiado', label: 'Modo guiado', description: 'Muestra orientación contextual al usar SAFE.' },
]
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

function SwitchRow({ title, description, value, disabled, onChange }: { title: string; description: string; value: boolean; disabled: boolean; onChange: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 last:border-0"><div><strong>{title}</strong><p>{description}</p></div><Switch checked={value} disabled={disabled} onCheckedChange={onChange} label={title} /></div>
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
      await logout()
      navigate('/login?password_changed=1', { replace: true })
    } catch (error) { setPwdError(errorMessage(error, 'No pudimos cambiar la contraseña.')) }
    finally { setPwdSaving(false) }
  }

  return <>
    <AdminPageHeader title="Configuración" description="Administra tu cuenta, seguridad y preferencias personales." />
    <AdminCard className="mt-5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><User aria-hidden="true" size={19} /><div><h2>Cuenta</h2><p>Tus datos de acceso como administrador.</p></div></div><AdminButton variant="secondary" onClick={() => navigate('/app/configuracion/cuenta')}>Editar cuenta</AdminButton></div>
      <dl className="detail-list mt-4"><div className="detail-row"><dt>Nombres</dt><dd>{user.nombres}</dd></div><div className="detail-row"><dt>Apellidos</dt><dd>{user.apellidos}</dd></div><div className="detail-row"><dt>Correo electrónico</dt><dd>{user.correo}</dd></div></dl>
    </AdminCard>

    <AdminCard className="mt-5 p-4">
      <div className="flex items-start gap-3"><KeyRound aria-hidden="true" size={19} /><div><h2>Seguridad</h2><p>Protección de tu cuenta administrativa.</p></div></div>
      <div className="mt-4"><AdminMfaSettings enabled={user.mfaHabilitado} /></div>
      <h3 className="mt-5 text-base font-semibold">Cambiar contraseña</h3>
      <form className="mt-3" onSubmit={(event) => void submitPassword(event)}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="form-field"><label htmlFor={`${baseId}-pwd-current`}>Contraseña actual</label><input id={`${baseId}-pwd-current`} type="password" autoComplete="current-password" value={pwd.actual} aria-invalid={Boolean(pwdValidation && !pwd.actual)} aria-describedby={pwdValidation && !pwd.actual ? `${baseId}-pwd-validation` : undefined} onChange={(e) => setPwd({ ...pwd, actual: e.target.value })} /></div>
          <div className="form-field"><label htmlFor={`${baseId}-pwd-new`}>Contraseña nueva</label><input id={`${baseId}-pwd-new`} type="password" autoComplete="new-password" value={pwd.nueva} aria-invalid={Boolean(pwdValidation && (!pwd.nueva || pwd.nueva.length < 12))} aria-describedby={pwdValidation && (!pwd.nueva || pwd.nueva.length < 12) ? `${baseId}-pwd-validation` : undefined} onChange={(e) => setPwd({ ...pwd, nueva: e.target.value })} /></div>
          <div className="form-field"><label htmlFor={`${baseId}-pwd-confirm`}>Confirma contraseña nueva</label><input id={`${baseId}-pwd-confirm`} type="password" autoComplete="new-password" value={pwd.confirma} aria-invalid={Boolean(pwdValidation && pwd.nueva !== pwd.confirma)} aria-describedby={pwdValidation && pwd.nueva !== pwd.confirma ? `${baseId}-pwd-validation` : undefined} onChange={(e) => setPwd({ ...pwd, confirma: e.target.value })} /></div>
        </div>
        {pwdValidation && <p id={`${baseId}-pwd-validation`} role="alert" className="mt-2">{pwdValidation}</p>}{pwdError && <p role="alert" className="mt-2">{pwdError}</p>}
        <AdminButton type="submit" variant="primary" disabled={pwdSaving} className="mt-3">{pwdSaving ? 'Actualizando…' : 'Cambiar contraseña'}</AdminButton>
      </form>
    </AdminCard>

    <AdminCard className="mt-5 p-4">
      <div className="flex items-start gap-3"><Mail aria-hidden="true" size={19} /><div><h2>Preferencias personales</h2><p>Estas opciones se guardan en tu cuenta.</p></div></div>
      {loadingPreferences && <p role="status" className="mt-4">Cargando tus preferencias…</p>}
      {preferencesError && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2"><span>{preferencesError}</span><AdminButton variant="secondary" onClick={retryPreferences}>Reintentar</AdminButton></div>}
      {preferencesSaved && <p role="status" className="mt-3 flex items-center gap-2"><CheckCircle2 aria-hidden="true" size={16} />Preferencia guardada.</p>}
      {preferences && !loadingPreferences && <div className="mt-3">
        {PREFERENCES.map(({ key, label, description }) => <SwitchRow key={key} title={label} description={description} value={preferences[key]} disabled={savingPreference !== null} onChange={() => void updatePreference(key, !preferences[key])} />)}
        <div className="form-field mt-3 max-w-sm"><label htmlFor={`${baseId}-frequency`}>Frecuencia del resumen</label><select id={`${baseId}-frequency`} value={preferences.frecuencia_resumen} disabled={savingPreference !== null} onChange={(event) => void updatePreference('frecuencia_resumen', event.target.value as UserPreferences['frecuencia_resumen'])}>{FRECUENCIAS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
      </div>}
    </AdminCard>

    <AdminCard className="mt-5 p-4">
      <div className="flex items-start gap-3"><Info aria-hidden="true" size={19} /><div><h2>Configuración global</h2><p>Información informativa para administradores.</p></div></div>
      <p className="mt-4 rounded-md border border-line bg-surface-subtle p-3 text-sm">Los parámetros globales de seguridad, sesiones, correo SMTP, recordatorios generales, versión, licencia y estado de servicios están <strong>no disponibles para consulta o edición en esta versión</strong>.</p>
      <div className="mt-4 border-t border-line pt-4"><h3 className="font-semibold">Comunicaciones y plantillas</h3><p className="mt-1 text-sm">Referencia de comunicaciones del sistema. La gestión no está disponible desde esta pantalla.</p></div>
    </AdminCard>

    <AdminCard className="mt-5 overflow-hidden p-0"><div className="flex items-start gap-3 p-4"><ScrollText aria-hidden="true" size={19} /><div><h2>Privacidad y legal</h2><p>Documentos legales que rigen el uso de SAFE.</p></div></div>
      <Accordion type="single" collapsible className="px-4 pb-2" value={documentoAbierto ?? undefined} onValueChange={(v) => setDocumentoAbierto(v || null)}>{DOCUMENTOS_LEGALES.map((doc) => <AccordionItem key={doc.id} value={doc.id}><AccordionTrigger className="text-left text-sm font-medium">{doc.titulo}</AccordionTrigger><AccordionContent className="text-sm"><p>{doc.descripcion}</p>{doc.href && <a href={doc.href} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-navy-600 hover:underline">Ver documento completo →</a>}</AccordionContent></AccordionItem>)}</Accordion>
    </AdminCard>
  </>
}
