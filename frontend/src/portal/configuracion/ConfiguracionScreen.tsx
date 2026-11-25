import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Eye, EyeOff, TriangleAlert, UserRound, type LucideIcon } from 'lucide-react'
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
  const { user, logout } = useAuth()
  const { preferencias, actualizarPreferencia, isReadOnlyTour, empresaActiva } = usePortalData()
  const [tema, setTema] = useTemaPreferencia()
  const [apiPreferencias, setApiPreferencias] = useState<PreferenciaUsuario | null>(null)
  const [preferenciasError, setPreferenciasError] = useState('')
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
  }, [])

  if (!user) return null

  const savedPreferences = apiPreferencias ?? preferencias

  async function guardarPreferencia<K extends keyof PreferenciaUsuario>(key: K, value: PreferenciaUsuario[K]) {
    const previous = savedPreferences
    if (!preferencesLoaded.current) editsDuringInitialLoad.current[key] = value
    setApiPreferencias({ ...previous, [key]: value })
    actualizarPreferencia(key, value)
    setPreferenciasError('')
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
      setPasswordError('Revisa los campos de contrasena.')
      return
    }
    try {
      await changePassword(pwd.actual, pwd.nueva)
      await logout({ redirectTo: '/login?password_changed=1' })
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No pudimos cambiar la contrasena.')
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
        <div className="mt-3.5 border-b border-line-soft pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink-900">Autenticacion en dos pasos (2FA)<AyudaConfiguracionEmpresa tema="Autenticación en dos pasos" texto={AYUDA_CONFIGURACION.autenticacion} /></p>
              <p className="mt-1 text-[12.5px] text-ink-500">
                {user.mfaHabilitado ? 'Protegida con una aplicacion TOTP.' : 'Usa una aplicacion autenticadora para proteger el inicio de sesion.'}
              </p>
            </div>
            {user.mfaHabilitado ? (
              <Button variant="outline" onClick={() => { setMfaMode('disable'); setMfaError('') }}>
                Desactivar 2FA
              </Button>
            ) : null}
          </div>
          {!user.mfaHabilitado && !mfaSetupData ? (
            <div className="mt-3 flex max-w-md flex-wrap items-end gap-2">
              <div className="min-w-56 flex-1">
                <div className="flex items-center gap-1.5"><Label htmlFor="mfa-current-password">Confirma tu contrasena actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
                <Input id="mfa-current-password" type="password" autoComplete="current-password" value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} />
              </div>
              <Button onClick={() => void iniciarMfa()} disabled={mfaBusy || !mfaPassword}>
                {mfaBusy ? 'Preparando…' : 'Configurar 2FA'}
              </Button>
            </div>
          ) : null}
          {mfaSetupData ? (
            <div className="mt-3 max-w-xl rounded-lg bg-surface p-3.5">
              <p className="text-sm font-semibold">Agrega SAFE a tu aplicacion autenticadora</p>
              <p className="mt-1 text-xs text-ink-700">Ingresa esta clave manualmente y confirma con el codigo de seis digitos.</p>
              <code className="mt-2 block break-all rounded bg-white p-2 text-sm">{mfaSetupData.secret}</code>
              <div className="mt-3 flex items-center gap-1.5"><Label htmlFor="mfa-enable-code">Codigo de autenticacion</Label><AyudaConfiguracionEmpresa tema="Código de autenticación" texto={AYUDA_CONFIGURACION.codigoAutenticacion} /></div>
              <Input id="mfa-enable-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, ''))} />
              <div className="mt-3 flex gap-2">
                <Button onClick={() => void confirmarMfa()} disabled={mfaBusy || mfaCode.length !== 6}>Activar y volver a iniciar sesion</Button>
                <Button variant="outline" onClick={() => { setMfaSetupData(null); setMfaMode(null); setMfaCode('') }}>Cancelar</Button>
              </div>
            </div>
          ) : null}
          {user.mfaHabilitado && mfaMode === 'disable' ? (
            <div className="mt-3 max-w-md space-y-2 rounded-lg bg-surface p-3.5">
              <div className="flex items-center gap-1.5"><Label htmlFor="mfa-disable-code">Codigo de autenticacion</Label><AyudaConfiguracionEmpresa tema="Código de autenticación" texto={AYUDA_CONFIGURACION.codigoAutenticacion} /></div>
              <Input id="mfa-disable-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, ''))} />
              <div className="flex items-center gap-1.5"><Label htmlFor="mfa-disable-password">Contrasena actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
              <Input id="mfa-disable-password" type="password" autoComplete="current-password" value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} />
              <div className="flex gap-2">
                <Button variant="destructive" onClick={() => void confirmarMfa()} disabled={mfaBusy || mfaCode.length !== 6 || !mfaPassword}>Desactivar y volver a iniciar sesion</Button>
                <Button variant="outline" onClick={() => { setMfaMode(null); setMfaCode(''); setMfaPassword('') }}>Cancelar</Button>
              </div>
            </div>
          ) : null}
          {mfaError ? <p role="alert" className="mt-2 text-sm text-red-700">{mfaError}</p> : null}
        </div>

        <h3 className="mt-4 text-sm font-semibold text-ink-900">Cambiar contraseña</h3>
        <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="pwd-actual">Contraseña actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
            <Input
              id="pwd-actual"
              type={pwdVisible ? 'text' : 'password'}
              value={pwd.actual}
              onChange={(e) => setPwd((p) => ({ ...p, actual: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="pwd-nueva">Contraseña nueva</Label><AyudaConfiguracionEmpresa tema="Contraseña nueva" texto={AYUDA_CONFIGURACION.contrasenaNueva} /></div>
            <Input
              id="pwd-nueva"
              type={pwdVisible ? 'text' : 'password'}
              value={pwd.nueva}
              onChange={(e) => setPwd((p) => ({ ...p, nueva: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="pwd-confirma">Confirma contraseña nueva</Label><AyudaConfiguracionEmpresa tema="Confirmar contraseña nueva" texto={AYUDA_CONFIGURACION.confirmarContrasena} /></div>
            <Input
              id="pwd-confirma"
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
        {passwordError ? <p role="alert" className="mt-2.5 text-sm text-red-700">{passwordError}</p> : null}
        <div className="mt-3.5 flex flex-wrap gap-2.5">
          <Button onClick={() => void handleCambiarPwd()}>Cambiar contraseña</Button>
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
        {preferenciasError ? <p role="alert" className="mt-2 text-sm text-red-700">{preferenciasError}</p> : null}
        <div className="mt-3.5 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3.5">
            <p className="text-[13.5px] font-semibold text-ink-900">Notificaciones internas</p>
            <Switch
              checked={savedPreferences.notificacionesInternas}
              onCheckedChange={() => guardarPreferencia('notificacionesInternas', !savedPreferences.notificacionesInternas)}
              label="Notificaciones internas"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3.5">
            <p className="text-[13.5px] font-semibold text-ink-900">Notificaciones por correo</p>
            <Switch
              checked={savedPreferences.notificacionesCorreo}
              onCheckedChange={() => guardarPreferencia('notificacionesCorreo', !savedPreferences.notificacionesCorreo)}
              label="Notificaciones por correo"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3.5">
            <p className="text-[13.5px] text-ink-900">Alertas tributarias</p>
            <Switch
              checked={savedPreferences.recordatoriosTributarios}
              onCheckedChange={() => guardarPreferencia('recordatoriosTributarios', !savedPreferences.recordatoriosTributarios)}
              label="Alertas tributarias"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3.5">
            <p className="text-[13.5px] text-ink-900">Solicitudes y contacto</p>
            <Switch
              checked={savedPreferences.notificacionesContacto}
              onCheckedChange={() => guardarPreferencia('notificacionesContacto', !savedPreferences.notificacionesContacto)}
              label="Solicitudes y contacto"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3.5">
            <p className="text-[13.5px] text-ink-900">Suscripción y pagos</p>
            <Switch
              checked={savedPreferences.notificacionesSuscripcion}
              onCheckedChange={() => guardarPreferencia('notificacionesSuscripcion', !savedPreferences.notificacionesSuscripcion)}
              label="Suscripción y pagos"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[13.5px] text-ink-900">Resumen de actividad<AyudaConfiguracionEmpresa tema="Frecuencia de resumen" texto={AYUDA_CONFIGURACION.frecuenciaResumen} /></p>
            </div>
            <Select
              value={savedPreferences.frecuenciaResumen}
              onValueChange={(v) => guardarPreferencia('frecuenciaResumen', v as FrecuenciaResumen)}
            >
              <SelectTrigger className="w-[160px]" aria-label="Frecuencia de resumen">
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
          </div>
        </div>
      </Card>

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold text-ink-900">Preferencias</h2>
        <div className="mt-3.5 flex flex-wrap items-end gap-5">
          <div>
            <div className="flex items-center gap-1.5"><Label htmlFor="cfg-tema">Tema</Label><AyudaConfiguracionEmpresa tema="Tema" texto={AYUDA_CONFIGURACION.tema} /></div>
            <Select value={tema} onValueChange={(v) => setTema(v as 'claro' | 'oscuro')}>
              <SelectTrigger id="cfg-tema" className="mt-1.5 w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="claro">Claro</SelectItem>
                <SelectItem value="oscuro">Oscuro</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-[11.5px] text-ink-500">Se guarda en este navegador</p>
          </div>
          <div className="flex items-center gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink-900">Modo guiado<AyudaConfiguracionEmpresa tema="Modo guiado" texto={AYUDA_CONFIGURACION.modoGuiado} /></p>
              <p className="mt-1 text-[11px] text-ink-500">Muestra ayudas contextuales en cada módulo.</p>
            </div>
            <Switch
              checked={savedPreferences.modoGuiado}
              onCheckedChange={() => guardarPreferencia('modoGuiado', !savedPreferences.modoGuiado)}
              label="Modo guiado"
            />
          </div>
        </div>
      </Card>

      <SuscripcionResumen modoTour={isReadOnlyTour} />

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

      <section aria-labelledby="opciones-avanzadas" className="overflow-hidden rounded-xl border border-line bg-card">
        <header className="border-b border-line-soft px-4.5 py-4">
          <h2 id="opciones-avanzadas" className="text-[16px] font-semibold text-ink-900">Opciones avanzadas</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">Descarga tus datos o solicita el cierre de tu cuenta.</p>
        </header>
        <div className="divide-y divide-line-soft">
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
            <AccountDataExport deshabilitado={isReadOnlyTour} />
          </FilaAvanzada>
          <FilaAvanzada
            icono={TriangleAlert}
            titulo="Eliminar cuenta"
            descripcion="Envía una solicitud para cerrar tu cuenta. El equipo de SAFE la revisa antes de borrar tus datos."
            peligro
          >
            <SolicitudEliminacionCuenta deshabilitado={isReadOnlyTour} />
          </FilaAvanzada>
        </div>
      </section>
    </section>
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
