import { CollaboratorMfaSettings } from '@/portal/colaborador/configuracion/CollaboratorMfaSettings'

export function AdminMfaSettings({ enabled }: { enabled: boolean }) {
  return (
    <section aria-labelledby="admin-mfa-title">
      <h3 id="admin-mfa-title" className="text-sm font-semibold text-ink-900">
        MFA es obligatorio para administradores
      </h3>
      <p className="mt-1 text-sm text-ink-700">
        Cada cuenta administrativa debe confirmar el inicio de sesión con una aplicación TOTP.
      </p>
      <CollaboratorMfaSettings enabled={enabled} allowDisable={false} />
    </section>
  )
}
