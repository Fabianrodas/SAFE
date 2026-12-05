import { useState } from 'react'
import { ArrowLeft, Mail, MailCheck } from 'lucide-react'
import { AuthPhotoPanel } from '@/components/AuthPhotoPanel'
import { LOGIN_PHOTOS } from '@/components/auth-photos'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import safeLogoDark from '@/assets/safe-logo-dark.png'

export function ForgotPasswordPage({
  onVolver,
  onIrInicio,
  onSolicitar,
  onAbrirCorreoLocal,
}: {
  onVolver: () => void
  onIrInicio?: () => void
  onSolicitar: (email: string) => Promise<void>
  onAbrirCorreoLocal?: (email: string) => Promise<void>
}) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [localMailError, setLocalMailError] = useState('')

  async function requestReset() {
    setSubmitting(true)
    setError('')
    try {
      await onSolicitar(email)
      setSent(true)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No pudimos procesar la solicitud.')
    } finally {
      setSubmitting(false)
    }
  }

  async function openLocalReset() {
    if (!onAbrirCorreoLocal) return
    setLocalMailError('')
    try {
      await onAbrirCorreoLocal(email)
    } catch (requestError) {
      setLocalMailError(
        requestError instanceof Error
          ? requestError.message
          : 'Todavía no hay un enlace de recuperación en el buzón local.',
      )
    }
  }

  return (
    <div className="grid min-h-[100dvh] bg-surface/60 lg:grid-cols-2">
      <div className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12 lg:bg-white lg:px-16 xl:px-24">
        <div className="animate-safe-fade-up w-full max-w-md rounded-2xl border border-line/80 bg-white p-6 shadow-[var(--shadow-card)] sm:p-8 lg:border-0 lg:p-0 lg:shadow-none">
          <button
            type="button"
            onClick={onIrInicio}
            className="flex items-center transition-opacity hover:opacity-80"
          >
            <img src={safeLogoDark} alt="SAFE" className="h-8 w-auto" />
          </button>

          <button
            type="button"
            onClick={onVolver}
            className="mt-8 flex items-center gap-1.5 text-sm font-medium text-ink-700 transition-colors hover:text-navy-600"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver a iniciar sesión
          </button>

          {!sent ? (
            <>
              <h1 className="mt-5 font-display text-3xl font-extrabold text-navy-900">
                Recuperar contraseña
              </h1>
              <p className="mt-2 text-sm text-ink-700">
                Ingresa tu correo corporativo y te enviaremos un enlace para restablecerla.
              </p>
              {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}

              <form
                className="mt-7 space-y-5"
                onSubmit={(e) => {
                  e.preventDefault()
                  void requestReset()
                }}
              >
                <div>
                  <Label htmlFor="recovery-email">Correo electrónico</Label>
                  <Input
                    id="recovery-email"
                    type="email"
                    autoComplete="email"
                    placeholder="tu@empresa.ec"
                    className="mt-1.5 h-11"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <Button type="submit" size="lg" className="w-full hover:scale-[1.01]" disabled={submitting}>
                  {submitting ? 'Enviando…' : 'Enviar enlace de recuperación'}
                </Button>
              </form>
            </>
          ) : (
            <div className="animate-safe-pop-in mt-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-soft text-emerald-deep">
                <MailCheck className="h-7 w-7" />
              </div>
              <h1 className="mt-5 font-display text-2xl font-extrabold text-navy-900">
                Revisa tu correo
              </h1>
              <p className="mt-2 text-sm text-ink-700">
                SAFE procesó la solicitud para cambiar la contraseña. Si el correo está registrado,
                el enlace estará disponible por el canal configurado; en desarrollo puedes abrirlo
                en el buzón local.
              </p>
              {onAbrirCorreoLocal ? (
                <div className="mt-4 rounded-lg border border-line bg-surface/60 p-3">
                  <p className="text-sm text-ink-700">
                    En desarrollo, el enlace se consulta en el buzón local de este equipo; no se envía correo externo.
                  </p>
                  {localMailError ? <p role="alert" className="mt-2 text-sm text-red-700">{localMailError}</p> : null}
                  <Button type="button" variant="outline" className="mt-3 w-full" onClick={() => { void openLocalReset() }}>
                    Abrir enlace del buzón local
                  </Button>
                </div>
              ) : null}

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Button
                  variant="outline"
                  size="lg"
                  className="flex-1 gap-2 hover:scale-[1.01]"
                  onClick={() => setSent(false)}
                >
                  <Mail className="h-4 w-4" />
                  Reenviar enlace
                </Button>
                <Button size="lg" className="flex-1 hover:scale-[1.01]" onClick={onVolver}>
                  Volver a iniciar sesión
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <AuthPhotoPanel
        heading="Tu empresa, tus números y tus fechas del SRI, siempre a la vista"
        subheading="Recuperar el acceso toma menos de un minuto."
        photos={LOGIN_PHOTOS}
      />
    </div>
  )
}
