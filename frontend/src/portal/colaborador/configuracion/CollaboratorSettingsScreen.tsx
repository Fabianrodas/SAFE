import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { Card } from '@/portal/components/Card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { useAuth } from '@/auth/AuthContext'
import { usePortalData } from '@/portal/PortalDataContext'
import { DOCUMENTOS_LEGALES } from '@/portal/configuracion/catalogo'
import { useTemaPreferencia } from '@/portal/configuracion/useTemaPreferencia'
import {
  changePassword,
  getAccountPreferences,
  updateAccountPreferences,
  type CollaboratorNotificationCategory,
  type CollaboratorNotificationFrequency,
} from '@/api/public'
import { CollaboratorMfaSettings } from './CollaboratorMfaSettings'
import { useOwnCollaboratorNotificationPreferences } from './use-own-collaborator-notification-preferences'
import { SolicitudEliminacionCuenta } from '@/portal/configuracion/SolicitudEliminacionCuenta'

const FILAS_NOTIFICACION: { categoria: CollaboratorNotificationCategory; label: string }[] = [
  { categoria: 'NEW_REQUEST', label: 'Nuevas solicitudes de citas' },
  { categoria: 'APPOINTMENT_REMINDER', label: 'Confirmaciones y recordatorios' },
  { categoria: 'CANCELLATION_RESCHEDULE', label: 'Cancelaciones y reagendamiento' },
  { categoria: 'NEW_REVIEW', label: 'Nuevas valoraciones' },
  { categoria: 'PRODUCT_UPDATES', label: 'Novedades y actualizaciones' },
]

const OPCIONES_FRECUENCIA: { valor: CollaboratorNotificationFrequency; etiqueta: string }[] = [
  { valor: 'INMEDIATA', etiqueta: 'Inmediata' },
  { valor: 'DIARIA', etiqueta: 'Diaria' },
  { valor: 'SEMANAL', etiqueta: 'Semanal' },
  { valor: 'MENSUAL', etiqueta: 'Mensual' },
  { valor: 'NINGUNA', etiqueta: 'Ninguna' },
]

type PasswordForm = { actual: string; nueva: string; confirma: string }

export function CollaboratorSettingsScreen() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { preferencias, actualizarPreferencia } = usePortalData()
  const notificationPreferences = useOwnCollaboratorNotificationPreferences()
  const [tema, setTema] = useTemaPreferencia()

  const [pwd, setPwd] = useState<PasswordForm>({ actual: '', nueva: '', confirma: '' })
  const [pwdVisible, setPwdVisible] = useState(false)
  const [pwdError, setPwdError] = useState<string | null>(null)
  const [pwdCargando, setPwdCargando] = useState(false)
  const [documentoAbierto, setDocumentoAbierto] = useState<string | null>(null)
  const [modoGuiadoApi, setModoGuiadoApi] = useState<boolean | null>(null)
  const [modoGuiadoCargaInicial, setModoGuiadoCargaInicial] = useState(true)
  const [modoGuiadoCargando, setModoGuiadoCargando] = useState(false)
  const [modoGuiadoError, setModoGuiadoError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getAccountPreferences()
      .then((value) => {
        if (active) {
          setModoGuiadoApi(value.modo_guiado)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setModoGuiadoError(error instanceof Error ? error.message : 'No pudimos cargar tus preferencias.')
        }
      })
      .finally(() => {
        if (active) setModoGuiadoCargaInicial(false)
      })
    return () => { active = false }
  }, [user?.userId])

  if (!user) return null

  const errorPwd = (() => {
    if (!pwd.nueva && !pwd.confirma) return ''
    if (pwd.nueva && pwd.nueva.length < 12) return 'La contraseña nueva debe tener al menos 12 caracteres.'
    if (pwd.confirma && pwd.nueva !== pwd.confirma) return 'Las contraseñas no coinciden.'
    return ''
  })()

  const handleCambiarPwd = async () => {
    setPwdError(null)
    if (!pwd.actual || !pwd.nueva || pwd.nueva !== pwd.confirma || pwd.nueva.length < 12) {
      setPwdError('Revisa los campos de contraseña.')
      return
    }
    setPwdCargando(true)
    try {
      await changePassword(pwd.actual, pwd.nueva)
      await logout()
      navigate('/login?password_changed=1', { replace: true })
    } catch (error) {
      setPwdError(error instanceof Error ? error.message : 'No pudimos cambiar la contraseña.')
    } finally {
      setPwdCargando(false)
    }
  }

  const modoGuiado = modoGuiadoApi ?? preferencias.modoGuiado

  const handleModoGuiado = async () => {
    const previous = modoGuiado
    const next = !previous
    setModoGuiadoApi(next)
    actualizarPreferencia('modoGuiado', next)
    setModoGuiadoError(null)
    setModoGuiadoCargando(true)
    try {
      const saved = await updateAccountPreferences({ modo_guiado: next })
      setModoGuiadoApi(saved.modo_guiado)
      actualizarPreferencia('modoGuiado', saved.modo_guiado)
    } catch (error) {
      setModoGuiadoApi(previous)
      actualizarPreferencia('modoGuiado', previous)
      setModoGuiadoError(error instanceof Error ? error.message : 'No pudimos guardar esta preferencia.')
    } finally {
      setModoGuiadoCargando(false)
    }
  }

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">Configuración</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Administra tu cuenta, seguridad, notificaciones y preferencias.
        </p>
      </div>

      <Card as="section" padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold text-ink-900">Cuenta</h2>
          <Button variant="outline" onClick={() => navigate('/app/configuracion/cuenta')}>
            Editar cuenta
          </Button>
        </div>
        <dl className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div>
            <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Nombres</dt>
            <dd className="mt-1 break-words text-[13.5px] text-ink-900">{user.nombres}</dd>
          </div>
          <div>
            <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Apellidos</dt>
            <dd className="mt-1 break-words text-[13.5px] text-ink-900">{user.apellidos}</dd>
          </div>
          <div>
            <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">
              Correo electrónico
            </dt>
            <dd className="mt-1 break-all text-[13.5px] text-ink-900">{user.correo}</dd>
          </div>
        </dl>
      </Card>

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold text-ink-900">Seguridad</h2>
        <CollaboratorMfaSettings enabled={user.mfaHabilitado} />

        <h3 className="mt-4 text-sm font-semibold text-ink-900">Cambiar contraseña</h3>
        <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div>
            <Label htmlFor="cfg-col-pwd-actual">Contraseña actual</Label>
            <Input
              id="cfg-col-pwd-actual"
              type={pwdVisible ? 'text' : 'password'}
              value={pwd.actual}
              onChange={(e) => setPwd((p) => ({ ...p, actual: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <Label htmlFor="cfg-col-pwd-nueva">Contraseña nueva</Label>
            <Input
              id="cfg-col-pwd-nueva"
              type={pwdVisible ? 'text' : 'password'}
              value={pwd.nueva}
              onChange={(e) => setPwd((p) => ({ ...p, nueva: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <Label htmlFor="cfg-col-pwd-confirma">Confirma contraseña nueva</Label>
            <Input
              id="cfg-col-pwd-confirma"
              type={pwdVisible ? 'text' : 'password'}
              value={pwd.confirma}
              onChange={(e) => setPwd((p) => ({ ...p, confirma: e.target.value }))}
              className="mt-1.5"
            />
          </div>
        </div>
        {errorPwd && (
          <p role="alert" className="mt-2.5 text-[12.5px] font-semibold text-destructive">
            {errorPwd}
          </p>
        )}
        {pwdError && (
          <p role="alert" className="mt-2.5 rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-semibold text-destructive">
            {pwdError}
          </p>
        )}
        <div className="mt-3.5 flex flex-wrap gap-2.5">
          <Button onClick={() => void handleCambiarPwd()} disabled={pwdCargando}>
            {pwdCargando ? 'Actualizando...' : 'Cambiar contraseña'}
          </Button>
          <Button variant="outline" type="button" onClick={() => setPwdVisible((v) => !v)}>
            {pwdVisible ? (
              <>
                <EyeOff className="mr-1.5 h-4 w-4" aria-hidden="true" /> Ocultar contraseñas
              </>
            ) : (
              <>
                <Eye className="mr-1.5 h-4 w-4" aria-hidden="true" /> Mostrar contraseñas
              </>
            )}
          </Button>
        </div>
      </Card>

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold text-ink-900">Notificaciones</h2>
        {notificationPreferences.isLoading && (
          <p role="status" className="mt-3.5 text-[13px] text-ink-500">Cargando tus preferencias…</p>
        )}
        {notificationPreferences.error && (
          <div role="alert" className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft px-3.5 py-2.5">
            <span className="text-[13px] font-medium text-destructive">{notificationPreferences.error}</span>
            <Button variant="outline" onClick={notificationPreferences.reload}>Reintentar</Button>
          </div>
        )}
        <div className="mt-3.5 hidden grid-cols-[1fr_140px_180px] gap-3 border-b border-line-soft pb-2.5 sm:grid">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">
            Tipo de notificación
          </span>
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Correo</span>
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">Frecuencia</span>
        </div>
        <div className="mt-2 flex flex-col divide-y divide-line-soft sm:mt-0">
          {FILAS_NOTIFICACION.map((fila) => {
            const pref = notificationPreferences.preferences.find((p) => p.categoria === fila.categoria)
            if (!pref) return null
            const saving = notificationPreferences.savingCategory !== null
            return (
              <div
                key={fila.categoria}
                className="flex flex-col gap-2.5 py-3 sm:grid sm:grid-cols-[1fr_140px_180px] sm:items-center sm:gap-3"
              >
                <span className="text-[13.5px] font-medium text-ink-900">{fila.label}</span>
                <Switch
                  checked={pref.correo_activo}
                  disabled={saving}
                  onCheckedChange={() => void notificationPreferences.update(fila.categoria, {
                    correo_activo: !pref.correo_activo,
                  })}
                  label={`Correo: ${fila.label}`}
                />
                <Select
                  value={pref.frecuencia}
                  onValueChange={(v) => void notificationPreferences.update(fila.categoria, {
                    frecuencia: v as CollaboratorNotificationFrequency,
                  })}
                >
                  <SelectTrigger aria-label={`Frecuencia: ${fila.label}`} className="w-full sm:w-[180px]" disabled={saving}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OPCIONES_FRECUENCIA.map((opcion) => (
                      <SelectItem key={opcion.valor} value={opcion.valor}>
                        {opcion.etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )
          })}
        </div>
      </Card>

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold text-ink-900">Preferencias</h2>
        <div className="mt-3.5 flex flex-wrap items-end gap-5">
          <div>
            <Label htmlFor="cfg-col-tema">Tema</Label>
            <Select value={tema} onValueChange={(v) => setTema(v as 'claro' | 'oscuro')}>
              <SelectTrigger id="cfg-col-tema" className="mt-1.5 w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="claro">Claro</SelectItem>
                <SelectItem value="oscuro">Oscuro</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-[11.5px] text-ink-500">Frontend-only, se guarda en el navegador</p>
          </div>
          <div className="flex items-center gap-3">
            <div>
              <p className="text-[13.5px] font-semibold text-ink-900">Modo guiado</p>
              <p className="mt-1 text-[11px] text-ink-500">Muestra ayudas contextuales en cada módulo.</p>
            </div>
            <Switch
              checked={modoGuiado}
              disabled={modoGuiadoCargaInicial || modoGuiadoCargando}
              onCheckedChange={() => void handleModoGuiado()}
              label="Modo guiado"
            />
          </div>
        </div>
        {modoGuiadoError && (
          <div role="alert" className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft px-3.5 py-2.5">
            <span className="text-[13px] font-medium text-destructive">{modoGuiadoError}</span>
            <Button variant="outline" onClick={() => {
              setModoGuiadoError(null)
              void getAccountPreferences().then((value) => {
                setModoGuiadoApi(value.modo_guiado)
              }).catch((error: unknown) => {
                setModoGuiadoError(error instanceof Error ? error.message : 'No pudimos cargar tus preferencias.')
              })
            }}>
              Reintentar
            </Button>
          </div>
        )}
      </Card>

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <h2 className="border-b border-line-soft px-4.5 py-4 text-[16px] font-semibold text-ink-900">
          Privacidad y legal
        </h2>
        <Accordion
          type="single"
          collapsible
          className="px-4.5"
          value={documentoAbierto ?? undefined}
          onValueChange={(v) => setDocumentoAbierto(v || null)}
        >
          {DOCUMENTOS_LEGALES.map((doc) => (
            <AccordionItem key={doc.id} value={doc.id}>
              <AccordionTrigger className="text-left text-sm font-medium text-ink-900">
                {doc.titulo}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-ink-700">
                <p>{doc.descripcion}</p>
                {doc.href && (
                  <a
                    href={doc.href}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block font-semibold text-navy-600 hover:underline"
                  >
                    Ver documento completo →
                  </a>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4.5">
        <h2 className="text-[16px] font-semibold text-ink-900">Opciones avanzadas</h2>
        <p className="mt-2 text-sm text-ink-700">
          La exportación de datos del perfil profesional aún no está disponible. Puedes solicitar la
          eliminación de tu cuenta; el equipo SAFE revisará la solicitud.
        </p>
        <div className="mt-3.5 flex flex-wrap gap-2.5">
          <Button variant="outline" disabled>Exportar mis datos</Button>
        </div>
        <SolicitudEliminacionCuenta />
      </section>

    </section>
  )
}
