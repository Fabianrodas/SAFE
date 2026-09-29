import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function ResetPasswordPage({
  onRestablecer,
  onIrLogin,
}: {
  onRestablecer: (token: string, password: string) => Promise<void>
  onIrLogin: () => void
}) {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password.length < 12 || password.length > 128) {
      setError('La contraseña debe tener entre 12 y 128 caracteres.')
      return
    }
    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setSubmitting(true)
    try {
      await onRestablecer(token, password)
      setDone(true)
      window.history.replaceState(null, '', '/reset-password?reset=done')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'El enlace no es válido o venció.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[75vh] w-full max-w-lg items-center px-5 py-12">
      <section className="w-full rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)] sm:p-8">
        {done ? (
          <>
            <h1 className="font-display text-2xl font-extrabold text-navy-900">Contraseña actualizada</h1>
            <p role="status" className="mt-3 text-sm text-ink-700">Ya puedes iniciar sesión con tu nueva contraseña.</p>
            <Button className="mt-6 w-full" onClick={onIrLogin}>Ir a iniciar sesión</Button>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-extrabold text-navy-900">Crear nueva contraseña</h1>
            <p className="mt-2 text-sm text-ink-700">Usa una frase de 12 a 128 caracteres.</p>
            {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
            <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
              <div>
                <Label htmlFor="reset-password">Nueva contraseña</Label>
                <Input id="reset-password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
              <div>
                <Label htmlFor="reset-confirmation">Confirma la contraseña</Label>
                <Input id="reset-confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
              </div>
              <Button className="w-full" type="submit" disabled={submitting || token.length === 0}>
                {submitting ? 'Actualizando…' : 'Actualizar contraseña'}
              </Button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}
