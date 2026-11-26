import { useState } from 'react'
import { disableMfa, enableMfa, setupMfa, type MfaSetupResponse } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { MfaEnrollmentQr } from '@/components/MfaEnrollmentQr'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function CollaboratorMfaSettings({ enabled, allowDisable = true }: { enabled: boolean; allowDisable?: boolean }) {
  const { logout } = useAuth()
  const [setupData, setSetupData] = useState<MfaSetupResponse | null>(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [mode, setMode] = useState<'setup' | 'disable' | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function startSetup() {
    setBusy(true)
    setError('')
    try {
      setSetupData(await setupMfa(password))
      setMode('setup')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos configurar 2FA.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmChange() {
    if (!mode) return
    setBusy(true)
    setError('')
    try {
      if (mode === 'setup') await enableMfa(code)
      else await disableMfa(code, password)
      await logout({ redirectTo: '/login?mfa_updated=1' })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'El código no es válido.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="mt-4 rounded-xl border border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className={`grid size-9 shrink-0 place-items-center rounded-full ${
                enabled
                  ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
                  : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
              }`}
            >
              {enabled ? <ShieldCheck className="size-4.5" /> : <ShieldAlert className="size-4.5" />}
            </span>
            <div className="min-w-0">
            <p className="text-[14px] font-semibold text-ink-900">Autenticación en dos pasos (2FA)</p>
            <p className="mt-0.5 text-[12.5px] text-ink-500">
              {enabled
                ? 'Protegida con una aplicación TOTP.'
                : 'Usa una aplicación autenticadora para proteger el inicio de sesión.'}
            </p>
            </div>
          </div>
          {enabled && allowDisable && mode !== 'disable' ? (
            <Button variant="outline" onClick={() => { setMode('disable'); setError(''); setCode(''); setPassword('') }}>
              Desactivar 2FA
            </Button>
          ) : null}
        </div>

        {!enabled && !setupData ? (
          <div className="mt-3.5 flex max-w-lg flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <Label htmlFor="collab-mfa-current-password">Confirma tu contraseña actual</Label>
              <Input
                className="mt-1.5"
                id="collab-mfa-current-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <Button onClick={() => void startSetup()} disabled={busy || !password}>
              {busy ? 'Preparando…' : 'Configurar 2FA'}
            </Button>
          </div>
        ) : null}

        {setupData ? (
          <div className="mt-3 max-w-xl rounded-lg bg-surface p-3.5">
            <p className="text-sm font-semibold">Agrega SAFE a tu aplicación autenticadora</p>
            <p className="mt-1 text-xs text-ink-700">Escanea el código QR y confirma con el código de seis dígitos.</p>
            <MfaEnrollmentQr otpauthUri={setupData.otpauth_uri} manualSecret={setupData.secret} />
            <Label className="mt-3 block" htmlFor="collab-mfa-enable-code">Código de autenticación</Label>
            <Input
              id="collab-mfa-enable-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void confirmChange()} disabled={busy || code.length !== 6}>
                Activar y volver a iniciar sesión
              </Button>
              <Button variant="outline" onClick={() => { setSetupData(null); setMode(null); setCode('') }}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}

        {enabled && allowDisable && mode === 'disable' ? (
          <div className="mt-3 max-w-md space-y-2 rounded-lg bg-surface p-3.5">
            <Label htmlFor="collab-mfa-disable-code">Código de autenticación</Label>
            <Input
              id="collab-mfa-disable-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
            <Label htmlFor="collab-mfa-disable-password">Contraseña actual para desactivar 2FA</Label>
            <Input
              id="collab-mfa-disable-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="destructive"
                onClick={() => void confirmChange()}
                disabled={busy || code.length !== 6 || !password}
              >
                Desactivar y volver a iniciar sesión
              </Button>
              <Button variant="outline" onClick={() => { setMode(null); setCode(''); setPassword('') }}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}

        {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
      </div>
    </>
  )
}
