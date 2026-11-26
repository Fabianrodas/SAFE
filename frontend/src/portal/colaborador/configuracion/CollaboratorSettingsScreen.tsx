import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BadgeCheck,
  Bell,
  CalendarClock,
  CalendarX,
  Database,
  Eye,
  EyeOff,
  FileText,
  Inbox,
  KeyRound,
  Lightbulb,
  Lock,
  Megaphone,
  Moon,
  PencilLine,
  SlidersHorizontal,
  Star,
  Sun,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { IndiceEdicion, type SeccionIndice } from '@/portal/colaborador/perfil/editar/IndiceEdicion'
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
import { AccountDataExport } from '@/portal/configuracion/AccountDataExport'

const FILAS_NOTIFICACION: { categoria: CollaboratorNotificationCategory; label: string; detalle: string; icono: LucideIcon }[] = [
  { categoria: 'NEW_REQUEST', label: 'Nuevas solicitudes de citas', detalle: 'Cuando una empresa paga y te envía una solicitud.', icono: Inbox },
  { categoria: 'APPOINTMENT_REMINDER', label: 'Confirmaciones y recordatorios', detalle: 'Citas confirmadas y avisos antes de cada cita.', icono: CalendarClock },
  { categoria: 'CANCELLATION_RESCHEDULE', label: 'Cancelaciones y reagendamiento', detalle: 'Si una empresa cancela o mueve una cita.', icono: CalendarX },
  { categoria: 'NEW_REVIEW', label: 'Nuevas valoraciones', detalle: 'Cuando una empresa publica una reseña tuya.', icono: Star },
  { categoria: 'PRODUCT_UPDATES', label: 'Novedades y actualizaciones', detalle: 'Mejoras de SAFE para profesionales.', icono: Megaphone },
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
      await logout({ redirectTo: '/login?password_changed=1' })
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

  const iniciales = `${user.nombres.trim().charAt(0)}${user.apellidos.trim().charAt(0)}`.toUpperCase()

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">Configuración</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Administra tu cuenta, seguridad, notificaciones y preferencias.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
        <IndiceEdicion secciones={SECCIONES_CONFIG} etiqueta="Secciones de configuración" />

        <div className="flex min-w-0 flex-col gap-4.5">
          <Card as="section" padding="lg" id="cc-cuenta" aria-labelledby="cc-cuenta-titulo" className="scroll-mt-24">
            <div className="flex flex-wrap items-center gap-4">
              <span
                aria-hidden="true"
                className="grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-emerald-brand to-emerald-deep font-display text-[18px] font-bold text-white shadow-[var(--shadow-card)]"
              >
                {iniciales}
              </span>
              <div className="min-w-[12rem] flex-1">
                <h2 id="cc-cuenta-titulo" className="sr-only">Cuenta</h2>
                <p className="text-[18px] font-bold leading-tight text-ink-900">{user.nombres} {user.apellidos}</p>
                <p className="mt-0.5 break-all text-[13.5px] text-ink-700">{user.correo}</p>
                <p className="mt-1.5 flex flex-wrap gap-1.5 text-[12px] font-semibold">
                  <span className="inline-flex items-center gap-1 rounded-full bg-navy-500/10 px-2 py-0.5 text-navy-600 dark:text-navy-100">
                    <BadgeCheck className="size-3.5" aria-hidden="true" />
                    Colaborador SAFE
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                      user.mfaHabilitado
                        ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
                        : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
                    }`}
                  >
                    {user.mfaHabilitado ? 'Verificación en dos pasos activa' : 'Sin verificación en dos pasos'}
                  </span>
                </p>
              </div>
              <Button variant="outline" className="w-full sm:w-auto" onClick={() => navigate('/app/configuracion/cuenta')}>
                <PencilLine aria-hidden="true" /> Editar cuenta
              </Button>
            </div>
            <dl className="sr-only">
              <dt>Nombres</dt>
              <dd>{user.nombres}</dd>
              <dt>Apellidos</dt>
              <dd>{user.apellidos}</dd>
              <dt>Correo electrónico</dt>
              <dd>{user.correo}</dd>
            </dl>
          </Card>

          <Card as="section" padding="lg" id="cc-seguridad" aria-labelledby="cc-seguridad-titulo" className="scroll-mt-24">
            <EncabezadoSeccion id="cc-seguridad-titulo" icono={Lock} titulo="Seguridad" detalle="Protege el acceso a tu cuenta." />
            <CollaboratorMfaSettings enabled={user.mfaHabilitado} />

            <div className="mt-4 rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink-900">
                  <KeyRound className="size-4 text-ink-500" aria-hidden="true" />
                  Cambiar contraseña
                </h3>
                <button
                  type="button"
                  onClick={() => setPwdVisible((v) => !v)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-navy-100"
                >
                  {pwdVisible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                  {pwdVisible ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
                </button>
              </div>
              <p className="mt-1 text-[12.5px] text-ink-500">Al menos 12 caracteres. Después de cambiarla volverás a iniciar sesión.</p>
              <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div>
                  <Label htmlFor="cfg-col-pwd-actual">Contraseña actual</Label>
                  <Input
                    id="cfg-col-pwd-actual"
                    type={pwdVisible ? 'text' : 'password'}
                    autoComplete="current-password"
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
                    autoComplete="new-password"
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
                    autoComplete="new-password"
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
                <p role="alert" className="mt-2.5 rounded-lg border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[13px] font-semibold text-ink-900">
                  {pwdError}
                </p>
              )}
              <Button className="mt-3.5" onClick={() => void handleCambiarPwd()} disabled={pwdCargando}>
                {pwdCargando ? 'Actualizando...' : 'Cambiar contraseña'}
              </Button>
            </div>
          </Card>

          <Card as="section" padding="lg" id="cc-notificaciones" aria-labelledby="cc-notificaciones-titulo" className="scroll-mt-24">
            <EncabezadoSeccion
              id="cc-notificaciones-titulo"
              icono={Bell}
              titulo="Notificaciones"
              detalle="Elige qué avisos recibes por correo y con qué frecuencia."
            />
            {notificationPreferences.isLoading && (
              <p role="status" className="mt-3.5 text-[13px] text-ink-500">Cargando tus preferencias…</p>
            )}
            {notificationPreferences.error && (
              <div role="alert" className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3.5 py-2.5">
                <span className="text-[13px] font-medium text-ink-900">{notificationPreferences.error}</span>
                <Button variant="outline" onClick={notificationPreferences.reload}>Reintentar</Button>
              </div>
            )}
            <ul className="mt-2 flex flex-col divide-y divide-line">
              {FILAS_NOTIFICACION.map((fila) => {
                const pref = notificationPreferences.preferences.find((p) => p.categoria === fila.categoria)
                if (!pref) return null
                const saving = notificationPreferences.savingCategory !== null
                const Icono = fila.icono
                return (
                  <li
                    key={fila.categoria}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_10rem]"
                  >
                    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-ink-700">
                      <Icono className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-ink-900">{fila.label}</p>
                      <p className="text-[12.5px] text-ink-500">{fila.detalle}</p>
                    </div>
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
                      <SelectTrigger aria-label={`Frecuencia: ${fila.label}`} className="col-span-2 col-start-2 w-full sm:col-span-1 sm:col-start-auto" disabled={saving}>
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
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card as="section" padding="lg" id="cc-preferencias" aria-labelledby="cc-preferencias-titulo" className="scroll-mt-24">
            <EncabezadoSeccion id="cc-preferencias-titulo" icono={SlidersHorizontal} titulo="Preferencias" detalle="Cómo se ve y se comporta SAFE para ti." />
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-line p-4">
                <p className="text-[13.5px] font-semibold text-ink-900" id="cfg-col-tema-label">Tema</p>
                <div role="radiogroup" aria-labelledby="cfg-col-tema-label" className="mt-2.5 grid grid-cols-2 gap-2">
                  {([
                    { valor: 'claro', etiqueta: 'Claro', icono: Sun },
                    { valor: 'oscuro', etiqueta: 'Oscuro', icono: Moon },
                  ] as const).map(({ valor, etiqueta, icono: Icono }) => {
                    const activo = tema === valor
                    return (
                      <button
                        key={valor}
                        type="button"
                        role="radio"
                        aria-checked={activo}
                        onClick={() => setTema(valor)}
                        className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                          activo ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:border-ink-500'
                        }`}
                      >
                        <Icono className="size-4" aria-hidden="true" />
                        {etiqueta}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-2 text-[11.5px] text-ink-500">Se guarda en este navegador.</p>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-line p-4">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand">
                  <Lightbulb className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-ink-900">Modo guiado</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-500">Muestra ayudas (i) junto a cada dato para entender qué significa.</p>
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
              <div role="alert" className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3.5 py-2.5">
                <span className="text-[13px] font-medium text-ink-900">{modoGuiadoError}</span>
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

          <section id="cc-privacidad" aria-labelledby="cc-privacidad-titulo" className="scroll-mt-24 overflow-hidden rounded-xl border border-line bg-card">
            <div className="border-b border-line px-4.5 py-4">
              <EncabezadoSeccion id="cc-privacidad-titulo" icono={FileText} titulo="Privacidad y legal" detalle="Los documentos que rigen el uso de SAFE." />
            </div>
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
                        className="mt-2 inline-block font-semibold text-navy-600 hover:underline dark:text-navy-100"
                      >
                        Ver documento completo →
                      </a>
                    )}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>

          <section id="cc-datos" aria-labelledby="cc-datos-titulo" className="scroll-mt-24 overflow-hidden rounded-xl border border-line bg-card">
            <div className="border-b border-line px-4.5 py-4">
              <EncabezadoSeccion id="cc-datos-titulo" icono={Database} titulo="Opciones avanzadas" detalle="Descarga tus datos o solicita el cierre de tu cuenta." />
            </div>
            <div className="divide-y divide-line">
              <FilaAvanzada icono={UserRound} titulo="Mis datos" descripcion="Descarga en un archivo los datos de tu cuenta y tu perfil profesional.">
                <AccountDataExport />
              </FilaAvanzada>
              <FilaAvanzada
                icono={TriangleAlert}
                titulo="Eliminar cuenta"
                descripcion="Envía una solicitud para cerrar tu cuenta. El equipo de SAFE la revisa antes de borrar tus datos."
                peligro
              >
                <SolicitudEliminacionCuenta />
              </FilaAvanzada>
            </div>
          </section>
        </div>
      </div>
    </section>
  )
}

const SECCIONES_CONFIG: SeccionIndice[] = [
  { id: 'cc-cuenta', etiqueta: 'Cuenta', icono: UserRound },
  { id: 'cc-seguridad', etiqueta: 'Seguridad', icono: Lock },
  { id: 'cc-notificaciones', etiqueta: 'Notificaciones', icono: Bell },
  { id: 'cc-preferencias', etiqueta: 'Preferencias', icono: SlidersHorizontal },
  { id: 'cc-privacidad', etiqueta: 'Privacidad y legal', icono: FileText },
  { id: 'cc-datos', etiqueta: 'Tus datos', icono: Database },
]

function EncabezadoSeccion({ id, icono: Icono, titulo, detalle }: { id: string; icono: LucideIcon; titulo: string; detalle: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600 dark:text-navy-100">
        <Icono className="size-4.5" />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-[16px] font-semibold text-ink-900">{titulo}</h2>
        <p className="mt-0.5 text-[13px] text-ink-500">{detalle}</p>
      </div>
    </div>
  )
}

/** Fila de opción avanzada: mismo patrón que Configuración de empresa. */
function FilaAvanzada({ icono: Icono, titulo, descripcion, peligro = false, children }: {
  icono: LucideIcon
  titulo: string
  descripcion: string
  peligro?: boolean
  children: ReactNode
}) {
  return (
    <div className={`grid grid-cols-1 gap-3 px-4.5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center md:gap-6 ${peligro ? 'bg-destructive/5' : ''}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${peligro ? 'bg-destructive/12 text-destructive' : 'bg-navy-500/10 text-navy-600 dark:text-navy-100'}`}>
          <Icono className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className={`text-[14px] font-semibold ${peligro ? 'text-destructive' : 'text-ink-900'}`}>{titulo}</h3>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-500">{descripcion}</p>
        </div>
      </div>
      <div className="md:justify-self-end">{children}</div>
    </div>
  )
}
