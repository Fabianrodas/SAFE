import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  Building2,
  CalendarClock,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lightbulb,
  Lock,
  Mail,
  MessagesSquare,
  Moon,
  Newspaper,
  PencilLine,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { useAuth } from '@/auth/AuthContext'
import {
  changePassword,
  disableMfa,
  enableMfa,
  getAccountPreferences,
  setupMfa,
  updateAccountPreferences,
  type MfaSetupResponse,
  type UserPreferences,
} from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { Card } from '@/portal/components/Card'
import { AyudaConfiguracionEmpresa } from './AyudaConfiguracionEmpresa'
import type { FrecuenciaResumen } from '@/portal/types'
import type { PreferenciaUsuario } from '@/portal/types'
import { DOCUMENTOS_LEGALES } from './catalogo'
import { useTemaPreferencia } from './useTemaPreferencia'
import { SolicitudEliminacionCuenta } from './SolicitudEliminacionCuenta'
import { SuscripcionResumen } from './SuscripcionResumen'
import { CompanyDataExport } from './CompanyDataExport'
import { AccountDataExport } from './AccountDataExport'
import { AYUDA_CONFIGURACION } from './ayudas-campos'
import { EncabezadoSeccion } from '@/portal/components/EncabezadoSeccion'

const OPCIONES_RESUMEN: { valor: FrecuenciaResumen; etiqueta: string }[] = [
  { valor: 'NINGUNA', etiqueta: 'Ninguna' },
  { valor: 'SEMANAL', etiqueta: 'Semanal' },
  { valor: 'MENSUAL', etiqueta: 'Mensual' },
]

type PasswordForm = { actual: string; nueva: string; confirma: string }

const PREFERENCE_API_KEY: Record<keyof PreferenciaUsuario, keyof UserPreferences> = {
  notificacionesInternas: 'notificaciones_internas',
  notificacionesCorreo: 'notificaciones_correo',
  recordatoriosTributarios: 'recordatorios_tributarios',
  notificacionesContacto: 'notificaciones_contacto',
  notificacionesSuscripcion: 'notificaciones_suscripcion',
  frecuenciaResumen: 'frecuencia_resumen',
  modoGuiado: 'modo_guiado',
}

function fromApiPreferences(value: UserPreferences): PreferenciaUsuario {
  return {
    notificacionesInternas: value.notificaciones_internas,
    notificacionesCorreo: value.notificaciones_correo,
    recordatoriosTributarios: value.recordatorios_tributarios,
    notificacionesContacto: value.notificaciones_contacto,
    notificacionesSuscripcion: value.notificaciones_suscripcion,
    frecuenciaResumen: value.frecuencia_resumen,
    modoGuiado: value.modo_guiado,
  }
}

export function ConfiguracionScreen() {
  const navigate = useNavigate()
  const { user, logout, toggleMfa } = useAuth()
  const { preferencias, actualizarPreferencia, isReadOnlyTour, empresaActiva } = usePortalData()
  const [tema, setTema] = useTemaPreferencia()
  const [apiPreferencias, setApiPreferencias] = useState<PreferenciaUsuario | null>(null)
  const [preferenciasError, setPreferenciasError] = useState('')
  const [mensajeTour, setMensajeTour] = useState('')
  const preferencesLoaded = useRef(false)
  const editsDuringInitialLoad = useRef<Partial<PreferenciaUsuario>>({})

  const [pwd, setPwd] = useState<PasswordForm>({ actual: '', nueva: '', confirma: '' })
  const [pwdVisible, setPwdVisible] = useState(false)
  const [documentoAbierto, setDocumentoAbierto] = useState<string | null>(null)
  const [mfaSetupData, setMfaSetupData] = useState<MfaSetupResponse | null>(null)
  const [mfaPassword, setMfaPassword] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaMode, setMfaMode] = useState<'setup' | 'disable' | null>(null)
  const [mfaError, setMfaError] = useState('')
  const [mfaBusy, setMfaBusy] = useState(false)
  const [passwordError, setPasswordError] = useState('')

  useEffect(() => {
    if (isReadOnlyTour) {
      preferencesLoaded.current = true
      return
    }
    let mounted = true
    getAccountPreferences()
      .then((value) => {
        if (mounted) {
          setApiPreferencias({ ...fromApiPreferences(value), ...editsDuringInitialLoad.current })
          editsDuringInitialLoad.current = {}
          preferencesLoaded.current = true
        }
      })
      .catch((error: unknown) => {
        if (mounted) {
          preferencesLoaded.current = true
          setPreferenciasError(error instanceof Error ? error.message : 'No pudimos cargar preferencias.')
        }
      })
    return () => { mounted = false }
  }, [isReadOnlyTour, preferencias])

  if (!user) return null

  const savedPreferences = apiPreferencias ?? preferencias

  async function guardarPreferencia<K extends keyof PreferenciaUsuario>(key: K, value: PreferenciaUsuario[K]) {
    if (isReadOnlyTour && key !== 'modoGuiado') {
      setMensajeTour('No disponible en modo Tour.')
      return
    }
    const previous = savedPreferences
    if (!preferencesLoaded.current) editsDuringInitialLoad.current[key] = value
    setApiPreferencias({ ...previous, [key]: value })
    actualizarPreferencia(key, value)
    setPreferenciasError('')
    setMensajeTour('')
    if (isReadOnlyTour) return
    try {
      await updateAccountPreferences({ [PREFERENCE_API_KEY[key]]: value })
    } catch (error) {
      if (!preferencesLoaded.current) editsDuringInitialLoad.current[key] = previous[key]
      setApiPreferencias(previous)
      actualizarPreferencia(key, previous[key])
      setPreferenciasError(error instanceof Error ? error.message : 'No pudimos guardar la preferencia.')
    }
  }

  async function iniciarMfa() {
    setMfaBusy(true)
    setMfaError('')
    if (isReadOnlyTour) {
      setMfaSetupData({ secret: 'SAFE-TOUR-DEMO-ONLY', otpauth_uri: 'otpauth://totp/SAFE:tour?secret=DEMO' })
      setMfaMode('setup')
      setMfaBusy(false)
      setMensajeTour('')
      return
    }
    try {
      setMfaSetupData(await setupMfa(mfaPassword))
      setMfaMode('setup')
    } catch (error) {
      setMfaError(error instanceof Error ? error.message : 'No pudimos configurar MFA.')
    } finally {
      setMfaBusy(false)
    }
  }

  async function confirmarMfa() {
    setMfaBusy(true)
    setMfaError('')
    if (isReadOnlyTour) {
      toggleMfa()
      setMfaSetupData(null)
      setMfaMode(null)
      setMfaCode('')
      setMfaPassword('')
      setMensajeTour('El cambio de autenticación solo se aplicó a esta vista de muestra.')
      setMfaBusy(false)
      return
    }
    try {
      if (mfaMode === 'setup') await enableMfa(mfaCode)
      else await disableMfa(mfaCode, mfaPassword)
      await logout({ redirectTo: '/login?mfa_updated=1' })
    } catch (error) {
      setMfaError(error instanceof Error ? error.message : 'El codigo no es valido.')
    } finally {
      setMfaBusy(false)
    }
  }

  const errorPwd = (() => {
    if (!pwd.nueva && !pwd.confirma) return ''
    if (pwd.nueva && pwd.nueva.length < 12) return 'La contraseña nueva debe tener al menos 12 caracteres.'
    if (pwd.confirma && pwd.nueva !== pwd.confirma) return 'Las contraseñas no coinciden.'
    return ''
  })()

  const handleCambiarPwd = async () => {
    setPasswordError('')
    if (!pwd.actual || !pwd.nueva || pwd.nueva !== pwd.confirma || pwd.nueva.length < 12) {
      setPasswordError('Revisa los campos de contraseña.')
      return
    }
    if (isReadOnlyTour) {
      setMensajeTour('La contraseña no cambia en el modo Tour; solo estás probando este formulario.')
      return
    }
    try {
      await changePassword(pwd.actual, pwd.nueva)
      await logout({ redirectTo: '/login?password_changed=1' })
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No pudimos cambiar la contraseña.')
    }
  }

  const filasNotificacion: { key: 'notificacionesInternas' | 'notificacionesCorreo' | 'recordatoriosTributarios' | 'notificacionesContacto' | 'notificacionesSuscripcion'; titulo: string; detalle: string; icono: LucideIcon }[] = [
    { key: 'notificacionesInternas', titulo: 'Notificaciones internas', detalle: 'Avisos en la campana dentro de SAFE.', icono: Bell },
    { key: 'notificacionesCorreo', titulo: 'Notificaciones por correo', detalle: `Copias de los avisos importantes en ${user.correo}.`, icono: Mail },
    { key: 'recordatoriosTributarios', titulo: 'Alertas tributarias', detalle: 'Vencimientos de obligaciones con el SRI.', icono: CalendarClock },
    { key: 'notificacionesContacto', titulo: 'Solicitudes y contacto', detalle: 'Respuestas de profesionales del Marketplace.', icono: MessagesSquare },
    { key: 'notificacionesSuscripcion', titulo: 'Suscripción y pagos', detalle: 'Renovaciones, cobros y cambios de plan.', icono: CreditCard },
  ]
  const iniciales = `${user.nombres.trim().charAt(0)}${user.apellidos.trim().charAt(0)}`.toUpperCase()

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">Configuración</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Administra tu cuenta, seguridad, notificaciones y preferencias.
        </p>
      </div>
      {mensajeTour && <p role="status" className="text-sm text-ink-700">{mensajeTour}</p>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
        <IndiceSecciones />

        <div className="flex min-w-0 flex-col gap-4.5">
          <Card as="section" padding="lg" id="cfg-cuenta" aria-labelledby="cfg-cuenta-titulo" className="scroll-mt-24">
            <div className="flex flex-wrap items-center gap-4">
              <span
                aria-hidden="true"
                className="grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-navy-500 to-navy-700 font-display text-[18px] font-bold text-white shadow-[var(--shadow-card)]"
              >
                {iniciales}
              </span>
              <div className="min-w-[12rem] flex-1">
                <h2 id="cfg-cuenta-titulo" className="sr-only">Cuenta</h2>
                <p className="text-[18px] font-bold leading-tight text-ink-900">
                  {user.nombres} {user.apellidos}
                </p>
                <p className="mt-0.5 break-all text-[13.5px] text-ink-700">{user.correo}</p>
                <p className="mt-1.5 flex flex-wrap gap-1.5 text-[12px] font-semibold">
                  <span className="inline-flex items-center gap-1 rounded-full bg-navy-500/10 px-2 py-0.5 text-navy-600 dark:text-navy-100">
                    <Building2 className="size-3.5" aria-hidden="true" />
                    {empresaActiva.nombre}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                      user.mfaHabilitado
                        ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
                        : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
                    }`}
                  >
                    {user.mfaHabilitado ? <ShieldCheck className="size-3.5" aria-hidden="true" /> : <ShieldAlert className="size-3.5" aria-hidden="true" />}
                    {user.mfaHabilitado ? '2FA activa' : 'Sin 2FA'}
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

          <Card as="section" padding="lg" id="cfg-seguridad" aria-labelledby="cfg-seguridad-titulo" className="scroll-mt-24">
            <EncabezadoSeccion id="cfg-seguridad-titulo" icono={Lock} titulo="Seguridad" detalle="Protege el acceso a tu cuenta." />
            <div className="mt-4 rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`grid size-9 shrink-0 place-items-center rounded-full ${
                      user.mfaHabilitado
                        ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
                        : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
                    }`}
                  >
                    {user.mfaHabilitado ? <ShieldCheck className="size-4.5" /> : <ShieldAlert className="size-4.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[14px] font-semibold text-ink-900">
                      Autenticación en dos pasos (2FA)
                      <AyudaConfiguracionEmpresa tema="Autenticación en dos pasos" texto={AYUDA_CONFIGURACION.autenticacion} />
                    </p>
                    <p className="mt-0.5 text-[12.5px] text-ink-500">
                      {user.mfaHabilitado ? 'Protegida con una aplicación TOTP.' : 'Usa una aplicación autenticadora para proteger el inicio de sesión.'}
                    </p>
                  </div>
                </div>
                {user.mfaHabilitado ? (
                  <Button variant="outline" onClick={() => { setMfaMode('disable'); setMfaError('') }}>
                    Desactivar 2FA
                  </Button>
                ) : null}
              </div>
              {!user.mfaHabilitado && !mfaSetupData ? (
                <div className="mt-3.5 flex max-w-lg flex-wrap items-end gap-2">
                  <div className="min-w-56 flex-1">
                    <div className="flex items-center gap-1.5"><Label htmlFor="mfa-current-password">Confirma tu contraseña actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
                    <Input id="mfa-current-password" type="password" autoComplete="current-password" value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} className="mt-1.5" />
                  </div>
                  <Button onClick={() => void iniciarMfa()} disabled={mfaBusy || !mfaPassword}>
                    {mfaBusy ? 'Preparando…' : 'Configurar 2FA'}
                  </Button>
                </div>
              ) : null}
              {mfaSetupData ? (
                <div className="mt-3.5 max-w-xl rounded-lg bg-surface p-3.5">
                  <p className="text-sm font-semibold text-ink-900">Agrega SAFE a tu aplicación autenticadora</p>
                  <p className="mt-1 text-xs text-ink-700">Ingresa esta clave manualmente y confirma con el código de seis dígitos.</p>
                  <code className="mt-2 block break-all rounded bg-card p-2 text-sm text-ink-900">{mfaSetupData.secret}</code>
                  <div className="mt-3 flex items-center gap-1.5"><Label htmlFor="mfa-enable-code">Código de autenticación</Label><AyudaConfiguracionEmpresa tema="Código de autenticación" texto={AYUDA_CONFIGURACION.codigoAutenticacion} /></div>
                  <Input id="mfa-enable-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, ''))} className="mt-1.5" />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button onClick={() => void confirmarMfa()} disabled={mfaBusy || mfaCode.length !== 6}>Activar y volver a iniciar sesión</Button>
                    <Button variant="outline" onClick={() => { setMfaSetupData(null); setMfaMode(null); setMfaCode('') }}>Cancelar</Button>
                  </div>
                </div>
              ) : null}
              {user.mfaHabilitado && mfaMode === 'disable' ? (
                <div className="mt-3.5 max-w-md space-y-2 rounded-lg bg-surface p-3.5">
                  <div className="flex items-center gap-1.5"><Label htmlFor="mfa-disable-code">Código de autenticación</Label><AyudaConfiguracionEmpresa tema="Código de autenticación" texto={AYUDA_CONFIGURACION.codigoAutenticacion} /></div>
                  <Input id="mfa-disable-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, ''))} />
                  <div className="flex items-center gap-1.5"><Label htmlFor="mfa-disable-password">Contraseña actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
                  <Input id="mfa-disable-password" type="password" autoComplete="current-password" value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="destructive" onClick={() => void confirmarMfa()} disabled={mfaBusy || mfaCode.length !== 6 || !mfaPassword}>Desactivar y volver a iniciar sesión</Button>
                    <Button variant="outline" onClick={() => { setMfaMode(null); setMfaCode(''); setMfaPassword('') }}>Cancelar</Button>
                  </div>
                </div>
              ) : null}
              {mfaError ? <p role="alert" className="mt-2 text-sm text-destructive">{mfaError}</p> : null}
            </div>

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
                  <div className="flex items-center gap-1.5"><Label htmlFor="pwd-actual">Contraseña actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
                  <Input id="pwd-actual" type={pwdVisible ? 'text' : 'password'} autoComplete="current-password" value={pwd.actual} onChange={(e) => setPwd((p) => ({ ...p, actual: e.target.value }))} className="mt-1.5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5"><Label htmlFor="pwd-nueva">Contraseña nueva</Label><AyudaConfiguracionEmpresa tema="Contraseña nueva" texto={AYUDA_CONFIGURACION.contrasenaNueva} /></div>
                  <Input id="pwd-nueva" type={pwdVisible ? 'text' : 'password'} autoComplete="new-password" value={pwd.nueva} onChange={(e) => setPwd((p) => ({ ...p, nueva: e.target.value }))} className="mt-1.5" />
                  {pwd.nueva && (
                    <p className={`mt-1 text-[11.5px] font-semibold ${pwd.nueva.length >= 12 ? 'text-emerald-deep dark:text-emerald-brand' : 'text-ink-500'}`}>
                      {pwd.nueva.length >= 12 ? '✓ Longitud suficiente' : `${12 - pwd.nueva.length} caracteres más`}
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5"><Label htmlFor="pwd-confirma">Confirma contraseña nueva</Label><AyudaConfiguracionEmpresa tema="Confirmar contraseña nueva" texto={AYUDA_CONFIGURACION.confirmarContrasena} /></div>
                  <Input id="pwd-confirma" type={pwdVisible ? 'text' : 'password'} autoComplete="new-password" value={pwd.confirma} onChange={(e) => setPwd((p) => ({ ...p, confirma: e.target.value }))} className="mt-1.5" />
                  {pwd.confirma && (
                    <p className={`mt-1 text-[11.5px] font-semibold ${pwd.confirma === pwd.nueva ? 'text-emerald-deep dark:text-emerald-brand' : 'text-destructive'}`}>
                      {pwd.confirma === pwd.nueva ? '✓ Coinciden' : 'No coinciden'}
                    </p>
                  )}
                </div>
              </div>
              {errorPwd && (
                <p role="alert" className="mt-2.5 text-[12.5px] font-semibold text-destructive">
                  {errorPwd}
                </p>
              )}
              {passwordError ? <p role="alert" className="mt-2.5 text-sm text-destructive">{passwordError}</p> : null}
              <Button className="mt-3.5" onClick={() => void handleCambiarPwd()}>Cambiar contraseña</Button>
            </div>
          </Card>

          <Card as="section" padding="lg" id="cfg-notificaciones" aria-labelledby="cfg-notificaciones-titulo" className="scroll-mt-24">
            <EncabezadoSeccion id="cfg-notificaciones-titulo" icono={Bell} titulo="Notificaciones" detalle="Elige qué avisos recibes y por dónde." />
            {preferenciasError ? <p role="alert" className="mt-2 text-sm text-destructive">{preferenciasError}</p> : null}
            <ul className="mt-3 flex flex-col divide-y divide-line">
              {filasNotificacion.map(({ key, titulo, detalle, icono: Icono }) => (
                <li key={key} className="flex items-center gap-3 py-3">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-ink-700">
                    <Icono className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-ink-900">{titulo}</p>
                    <p className="text-[12.5px] text-ink-500">{detalle}</p>
                  </div>
                  <Switch
                    checked={savedPreferences[key]}
                    onCheckedChange={() => guardarPreferencia(key, !savedPreferences[key])}
                    label={titulo}
                  />
                </li>
              ))}
              <li className="flex flex-wrap items-center gap-3 py-3">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-ink-700">
                  <Newspaper className="size-4" />
                </span>
                <div className="min-w-[11rem] flex-1">
                  <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink-900">Resumen de actividad<AyudaConfiguracionEmpresa tema="Frecuencia de resumen" texto={AYUDA_CONFIGURACION.frecuenciaResumen} /></p>
                  <p className="text-[12.5px] text-ink-500">Un correo con lo más importante de tu empresa.</p>
                </div>
                <Select
                  value={savedPreferences.frecuenciaResumen}
                  onValueChange={(v) => guardarPreferencia('frecuenciaResumen', v as FrecuenciaResumen)}
                >
                  <SelectTrigger className="ml-11 w-[calc(100%-2.75rem)] sm:ml-0 sm:w-[150px]" aria-label="Frecuencia de resumen">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OPCIONES_RESUMEN.map((o) => (
                      <SelectItem key={o.valor} value={o.valor}>
                        {o.etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            </ul>
          </Card>

          <Card as="section" padding="lg" id="cfg-preferencias" aria-labelledby="cfg-preferencias-titulo" className="scroll-mt-24">
            <EncabezadoSeccion id="cfg-preferencias-titulo" icono={SlidersHorizontal} titulo="Preferencias" detalle="Cómo se ve y se comporta SAFE para ti." />
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-line p-4">
                <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink-900" id="cfg-tema-label">
                  Tema<AyudaConfiguracionEmpresa tema="Tema" texto={AYUDA_CONFIGURACION.tema} />
                </p>
                <div role="radiogroup" aria-labelledby="cfg-tema-label" className="mt-2.5 grid grid-cols-2 gap-2">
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
                          activo
                            ? 'border-navy-600 bg-navy-600 text-white'
                            : 'border-line bg-card text-ink-700 hover:border-ink-500'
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
                  <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink-900">Modo guiado<AyudaConfiguracionEmpresa tema="Modo guiado" texto={AYUDA_CONFIGURACION.modoGuiado} /></p>
                  <p className="mt-0.5 text-[12.5px] text-ink-500">Muestra ayudas (i) junto a cada dato para entender qué significa.</p>
                </div>
                <Switch
                  checked={savedPreferences.modoGuiado}
                  onCheckedChange={() => guardarPreferencia('modoGuiado', !savedPreferences.modoGuiado)}
                  label="Modo guiado"
                />
              </div>
            </div>
          </Card>

          <div id="cfg-suscripcion" className="scroll-mt-24">
            <SuscripcionResumen modoTour={isReadOnlyTour} />
          </div>

          <section id="cfg-privacidad" aria-labelledby="cfg-privacidad-titulo" className="scroll-mt-24 overflow-hidden rounded-xl border border-line bg-card">
            <div className="border-b border-line px-4.5 py-4">
              <EncabezadoSeccion id="cfg-privacidad-titulo" icono={FileText} titulo="Privacidad y legal" detalle="Los documentos que rigen el uso de SAFE." />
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

          <section id="cfg-datos" aria-labelledby="opciones-avanzadas" className="scroll-mt-24 overflow-hidden rounded-xl border border-line bg-card">
            <header className="border-b border-line px-4.5 py-4">
              <EncabezadoSeccion id="opciones-avanzadas" icono={Database} titulo="Opciones avanzadas" detalle="Descarga tus datos o solicita el cierre de tu cuenta." />
            </header>
            <div className="divide-y divide-line">
              <FilaAvanzada
                icono={Building2}
                titulo="Datos de la empresa"
                descripcion={`Descarga la información de ${empresaActiva.nombre} en un archivo que puedes abrir o guardar.`}
              >
                <CompanyDataExport />
              </FilaAvanzada>
              <FilaAvanzada
                icono={UserRound}
                titulo="Mis datos personales"
                descripcion="Descarga una copia de tu perfil y los datos de tu cuenta."
              >
                <AccountDataExport />
              </FilaAvanzada>
              <FilaAvanzada
                icono={TriangleAlert}
                titulo="Eliminar cuenta"
                descripcion="Envía una solicitud para cerrar tu cuenta. El equipo de SAFE la revisa antes de borrar tus datos."
                peligro
              >
                <SolicitudEliminacionCuenta modoTour={isReadOnlyTour} />
              </FilaAvanzada>
            </div>
          </section>
        </div>
      </div>
    </section>
  )
}

const SECCIONES: { id: string; etiqueta: string; icono: LucideIcon }[] = [
  { id: 'cfg-cuenta', etiqueta: 'Cuenta', icono: UserRound },
  { id: 'cfg-seguridad', etiqueta: 'Seguridad', icono: Lock },
  { id: 'cfg-notificaciones', etiqueta: 'Notificaciones', icono: Bell },
  { id: 'cfg-preferencias', etiqueta: 'Preferencias', icono: SlidersHorizontal },
  { id: 'cfg-suscripcion', etiqueta: 'Suscripción', icono: CreditCard },
  { id: 'cfg-privacidad', etiqueta: 'Privacidad y legal', icono: FileText },
  { id: 'cfg-datos', etiqueta: 'Tus datos', icono: Database },
]

/** Índice de secciones: lateral y fijo en escritorio, en fila desplazable en móvil. Marca la sección visible. */
function IndiceSecciones() {
  const [activa, setActiva] = useState(SECCIONES[0]!.id)

  useEffect(() => {
    // La sección activa es la última cuyo borde superior ya pasó la franja superior de la pantalla.
    const calcular = () => {
      let actual = SECCIONES[0]!.id
      for (const { id } of SECCIONES) {
        const elemento = document.getElementById(id)
        if (elemento && elemento.getBoundingClientRect().top <= 160) actual = id
      }
      // Al llegar al final, las últimas secciones no alcanzan la franja superior: marca la última.
      const primera = document.getElementById(SECCIONES[0]!.id)?.getBoundingClientRect()
      const ultima = document.getElementById(SECCIONES[SECCIONES.length - 1]!.id)?.getBoundingClientRect()
      if (primera && ultima && primera.top < 0 && ultima.bottom <= window.innerHeight + 2) {
        actual = SECCIONES[SECCIONES.length - 1]!.id
      }
      setActiva(actual)
    }
    calcular()
    window.addEventListener('scroll', calcular, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', calcular, { capture: true })
  }, [])

  return (
    <nav aria-label="Secciones de configuración" className="lg:sticky lg:top-24">
      <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {SECCIONES.map(({ id, etiqueta, icono: Icono }) => {
          const actual = activa === id
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${id}`}
                aria-current={actual ? 'location' : undefined}
                onClick={(evento) => {
                  evento.preventDefault()
                  setActiva(id)
                  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
                className={`flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 lg:rounded-lg lg:border-transparent lg:px-3 ${
                  actual
                    ? 'border-navy-600 bg-navy-600 text-white lg:bg-navy-500/10 lg:text-navy-700 dark:lg:text-white'
                    : 'border-line bg-card text-ink-700 hover:text-ink-900 lg:bg-transparent lg:hover:bg-surface'
                }`}
              >
                <Icono className="size-4 shrink-0" aria-hidden="true" />
                {etiqueta}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function FilaAvanzada({ icono: Icono, titulo, descripcion, peligro = false, children }: {
  icono: LucideIcon
  titulo: string
  descripcion: string
  peligro?: boolean
  children: ReactNode
}) {
  return (
    <div className={`grid grid-cols-1 gap-3 px-4.5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center md:gap-6 ${peligro ? 'bg-danger-soft/40' : ''}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${peligro ? 'bg-danger-soft text-destructive' : 'bg-navy-100 text-navy-700'}`}>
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
