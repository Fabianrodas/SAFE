import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { AuthPhotoPanel } from '@/components/AuthPhotoPanel'
import { SIGNUP_PHOTOS } from '@/components/auth-photos'
import { GoogleIcon } from '@/components/GoogleIcon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getCurrentLegalDocuments, getLocalVerificationLink, type LegalDocument, type RegistrationRequest } from '@/api/public'
import safeLogoDark from '@/assets/safe-logo-dark.png'

export function SignupPage({
  onCrearCuenta,
  verificationToken,
  verificationCompleted = false,
  verificationFailed = false,
  onVerifyEmail,
  onVerificationComplete,
  onIrLogin,
  onIrInicio,
  onIrTerminos,
  onIrPrivacidad,
}: {
  onCrearCuenta?: (payload: RegistrationRequest) => Promise<unknown>
  verificationToken?: string
  verificationCompleted?: boolean
  verificationFailed?: boolean
  onVerifyEmail?: (token: string) => Promise<unknown>
  onVerificationComplete?: (success: boolean) => void
  onIrLogin: () => void
  onIrInicio?: () => void
  onIrTerminos?: () => void
  onIrPrivacidad?: () => void
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [nombres, setNombres] = useState('')
  const [apellidos, setApellidos] = useState('')
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const [aceptoLegal, setAceptoLegal] = useState(false)
  const [legalDocuments, setLegalDocuments] = useState<LegalDocument[]>([])
  const [legalLoading, setLegalLoading] = useState(true)
  const [formError, setFormError] = useState('')
  const [createdEmail, setCreatedEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [abriendoVerificacion, setAbriendoVerificacion] = useState(false)
  const [errorVerificacionLocal, setErrorVerificacionLocal] = useState('')
  const verificationRequest = useRef<{ token: string; promise: Promise<unknown> } | null>(null)

  useEffect(() => {
    let mounted = true
    getCurrentLegalDocuments()
      .then((documents) => {
        if (mounted) setLegalDocuments(documents)
      })
      .catch((error: unknown) => {
        if (mounted) {
          setFormError(error instanceof Error ? error.message : 'No pudimos cargar los documentos legales.')
        }
      })
      .finally(() => {
        if (mounted) setLegalLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    if (!verificationToken || !onVerifyEmail) return
    if (verificationRequest.current?.token !== verificationToken) {
      verificationRequest.current = {
        token: verificationToken,
        promise: onVerifyEmail(verificationToken),
      }
    }
    const request = verificationRequest.current.promise
    let mounted = true
    request
      .then(() => {
        if (mounted) onVerificationComplete?.(true)
      })
      .catch(() => {
        if (mounted) onVerificationComplete?.(false)
      })
    return () => {
      mounted = false
    }
  }, [verificationToken, onVerifyEmail, onVerificationComplete])

  const requiredDocuments = ['TERMINOS', 'PRIVACIDAD']
    .map((type) => legalDocuments.find((document) => document.type === type))
    .filter((document): document is LegalDocument => document !== undefined)
  const legalReady = requiredDocuments.length === 2

  async function submitRegistration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (!legalReady) {
      setFormError('No están disponibles las versiones vigentes de Términos y Privacidad. Intenta más tarde.')
      return
    }
    if (!onCrearCuenta) {
      setFormError('El registro no está disponible en este momento. Intenta nuevamente más tarde.')
      return
    }

    setSubmitting(true)
    try {
      await onCrearCuenta({
        nombres,
        apellidos,
        correo,
        password,
        legal_document_ids: requiredDocuments.map((document) => document.id),
      })
      setCreatedEmail(correo.trim().toLowerCase())
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'No pudimos crear la cuenta. Revisa los datos e intenta nuevamente.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  // Sin proveedor de correo: en desarrollo, abre el enlace que el backend dejó en el buzón local.
  const verificarEnLocal = async () => {
    setAbriendoVerificacion(true)
    setErrorVerificacionLocal('')
    try {
      const { ruta } = await getLocalVerificationLink(createdEmail)
      window.location.assign(ruta)
    } catch {
      setErrorVerificacionLocal('No encontramos el enlace. Revisa la carpeta backend/.email-sink/.')
      setAbriendoVerificacion(false)
    }
  }

  return (
    <div className="grid min-h-[100dvh] bg-surface/60 lg:grid-cols-2">
      <AuthPhotoPanel
        heading="Ordena las finanzas, los impuestos y lo legal de tu PYME"
        subheading="Crea tu cuenta primero; puedes registrar tu empresa cuando tengas los datos a la mano."
        photos={SIGNUP_PHOTOS}
      />

      <div className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12 lg:bg-white lg:px-16 lg:py-6 xl:px-24 bajo:py-4">
        <div className="animate-safe-fade-up w-full max-w-md rounded-2xl border border-line/80 bg-white p-6 shadow-[var(--shadow-card)] sm:p-8 lg:border-0 lg:p-0 lg:shadow-none">
          <button
            type="button"
            onClick={onIrInicio}
            className="flex items-center transition-opacity hover:opacity-80"
          >
            <img src={safeLogoDark} alt="SAFE" className="h-8 w-auto" />
          </button>

          <h1 className="mt-8 font-display text-3xl font-extrabold text-navy-900 lg:mt-5 bajo:mt-3 bajo:text-[26px]">Crear cuenta</h1>
          <p className="mt-2 text-sm text-ink-700">Es gratis y toma menos de un minuto.</p>

          {verificationToken ? (
            <div role="status" className="mt-7 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
              Verificando tu correo…
            </div>
          ) : null}
          {verificationCompleted ? (
            <div role="status" className="mt-7 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              Correo verificado. Ya puedes iniciar sesión.
            </div>
          ) : null}
          {verificationFailed ? (
            <p role="alert" className="mt-7 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              El enlace de verificación es inválido, ya se usó o venció. Registra una cuenta nueva o solicita ayuda.
            </p>
          ) : null}
          {createdEmail ? (
            <div role="status" className="mt-7 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              Cuenta creada para <strong>{createdEmail}</strong>. Revisa tu correo y abre el enlace de verificación; vence en 30 minutos.
              {import.meta.env.DEV ? (
                <div className="mt-3 border-t border-emerald-200 pt-3">
                  <p className="text-emerald-900">Modo desarrollo: todavía no se envían correos. Puedes verificar la cuenta desde aquí.</p>
                  <Button type="button" size="sm" className="mt-2" disabled={abriendoVerificacion} onClick={() => void verificarEnLocal()}>
                    {abriendoVerificacion ? 'Abriendo…' : 'Verificar correo ahora'}
                  </Button>
                  {errorVerificacionLocal ? <p role="alert" className="mt-2 text-red-800">{errorVerificacionLocal}</p> : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {formError ? (
            <p role="alert" aria-live="polite" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {formError}
            </p>
          ) : null}

          <form
            className="mt-7 space-y-5 lg:mt-5 lg:space-y-4 bajo:mt-4 bajo:space-y-3"
            hidden={Boolean(verificationToken || verificationCompleted || verificationFailed || createdEmail)}
            onSubmit={submitRegistration}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="signup-nombres">Nombres</Label>
                <Input id="signup-nombres" placeholder="Mateo" className="mt-1.5 h-11 bajo:h-10" autoComplete="given-name" value={nombres} onChange={(event) => setNombres(event.target.value)} required />
              </div>
              <div>
                <Label htmlFor="signup-apellidos">Apellidos</Label>
                <Input id="signup-apellidos" placeholder="Villacís" className="mt-1.5 h-11 bajo:h-10" autoComplete="family-name" value={apellidos} onChange={(event) => setApellidos(event.target.value)} required />
              </div>
            </div>

            <div>
              <Label htmlFor="signup-email">Correo electrónico</Label>
              <Input
                id="signup-email"
                type="email"
                autoComplete="email"
                placeholder="mateo.villacis@empresa.ec"
                className="mt-1.5 h-11 bajo:h-10"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="signup-password">Contraseña</Label>
              <div className="relative mt-1.5">
                <Input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Mínimo 12 caracteres"
                  className="h-11 pr-11 bajo:h-10"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink-500 transition-colors hover:text-navy-600"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Checkbox
                id="signup-acepto"
                required
                disabled={!legalReady || legalLoading || submitting}
                checked={aceptoLegal}
                onCheckedChange={(checked) => setAceptoLegal(checked === true)}
                className="mt-0.5"
              />
              <Label htmlFor="signup-acepto" className="text-sm font-normal leading-relaxed text-ink-700">
                Acepto los{' '}
                <button
                  type="button"
                  onClick={onIrTerminos}
                  className="font-semibold text-navy-500 hover:text-navy-600 hover:underline"
                >
                  Términos y Condiciones
                </button>{' '}
                y la{' '}
                <button
                  type="button"
                  onClick={onIrPrivacidad}
                  className="font-semibold text-navy-500 hover:text-navy-600 hover:underline"
                >
                  Política de Privacidad
                </button>
, incluyendo el tratamiento de mis datos personales.
              </Label>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full hover:scale-[1.01] bajo:h-10"
              disabled={submitting || legalLoading || !legalReady || !aceptoLegal || Boolean(createdEmail)}
            >
              {submitting ? 'Creando cuenta…' : 'Crear cuenta'}
            </Button>

            <div className="flex items-center gap-3 text-xs text-ink-500">
              <span className="h-px flex-1 bg-line" />
              o continúa con
              <span className="h-px flex-1 bg-line" />
            </div>

            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full gap-2.5 hover:scale-[1.01] bajo:h-10"
            >
              <GoogleIcon className="h-4.5 w-4.5" />
              Continuar con Google
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-700 lg:mt-4 bajo:mt-3">
            ¿Ya tienes cuenta?{' '}
            <button
              type="button"
              onClick={onIrLogin}
              className="font-semibold text-navy-500 hover:text-navy-600 hover:underline"
            >
              Inicia sesión
            </button>
          </p>
        </div>
      </div>
    </div>
  )
}
