import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ApiRequestError } from '@/api/public'
import { Button } from './ui/button'

export function ActivateCollaboratorPage({
  onActivate,
  onIrLogin,
}: {
  onActivate: (token: string, password: string) => Promise<void>
  onIrLogin: () => void
}) {
  const location = useLocation()
  const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [activated, setActivated] = useState(false)

  useEffect(() => {
    if (activated && window.location.hash) {
      window.history.replaceState(window.history.state, '', '/activate-account')
    }
  }, [activated])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) {
      setError('El enlace no es válido o ya no está disponible. Solicita ayuda al equipo de SAFE.')
      return
    }
    if (password.length < 12 || password.length > 128) {
      setError('La contraseña debe tener entre 12 y 128 caracteres.')
      return
    }
    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setError(null)
    setLoading(true)
    try {
      await onActivate(token, password)
      setActivated(true)
      setPassword('')
      setConfirmation('')
    } catch (cause) {
      setError(cause instanceof ApiRequestError || cause instanceof Error
        ? cause.message
        : 'No pudimos activar tu cuenta. Revisa tu conexión e intenta nuevamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-[70vh] place-items-center bg-slate-50 px-5 py-12">
      <section aria-labelledby="activation-title" className="w-full max-w-lg rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-9">
        {activated ? (
          <div className="space-y-5 text-center">
            <h1 id="activation-title" className="font-display text-2xl font-semibold text-ink-900">
              Tu cuenta está activa
            </h1>
            <p className="text-sm leading-relaxed text-ink-700">
              Ya puedes iniciar sesión con el correo de tu postulación y la contraseña que elegiste.
            </p>
            <Button size="lg" onClick={onIrLogin}>Ir a iniciar sesión</Button>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={submit}>
            <div>
              <h1 id="activation-title" className="font-display text-2xl font-semibold text-ink-900">
                Activa tu cuenta de colaborador
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-700">
                Elige una contraseña para terminar de activar tu acceso al portal de SAFE.
              </p>
            </div>
            {!token && (
              <p role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Este enlace no es válido o ya no está disponible. Contacta al equipo de SAFE para recibir ayuda.
              </p>
            )}
            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
            <label className="block text-sm font-medium text-ink-900" htmlFor="activation-password">
              Nueva contraseña
              <input
                id="activation-password"
                autoComplete="new-password"
                className="mt-2 min-h-11 w-full rounded-lg border border-line px-3 text-ink-900 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100"
                type="password"
                minLength={12}
                maxLength={128}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label className="block text-sm font-medium text-ink-900" htmlFor="activation-confirmation">
              Confirma la contraseña
              <input
                id="activation-confirmation"
                autoComplete="new-password"
                className="mt-2 min-h-11 w-full rounded-lg border border-line px-3 text-ink-900 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100"
                type="password"
                minLength={12}
                maxLength={128}
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <Button className="w-full" size="lg" disabled={!token || loading}>
              {loading ? 'Activando cuenta…' : 'Activar cuenta'}
            </Button>
            <p className="text-center text-sm text-ink-600">
              ¿Ya activaste tu cuenta?{' '}
              <Link className="font-semibold text-navy-700 underline" to="/login">
                Inicia sesión
              </Link>
            </p>
          </form>
        )}
      </section>
    </main>
  )
}
