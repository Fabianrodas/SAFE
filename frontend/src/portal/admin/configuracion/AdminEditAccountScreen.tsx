import { useId, useState, type FormEvent } from 'react'
import { ArrowLeft, Save } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { updateAccount } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'

export function AdminEditAccountScreen() {
  const navigate = useNavigate()
  const { user, updateUser, logout } = useAuth()
  const [nombres, setNombres] = useState(user?.nombres ?? '')
  const [apellidos, setApellidos] = useState(user?.apellidos ?? '')
  const [correo, setCorreo] = useState(user?.correo ?? '')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const baseId = useId().replace(/:/g, '')
  const idFor = (field: string) => `${baseId}-${field}`
  const emailChanged = Boolean(user && correo.trim().toLowerCase() !== user.correo.toLowerCase())

  if (!user) return null

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    const normalizedEmail = correo.trim().toLowerCase()
    if (!nombres.trim() || !apellidos.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Completa nombres, apellidos y un correo válido.')
      return
    }
    const changedEmail = normalizedEmail !== user.correo.toLowerCase()
    if (changedEmail && !password) {
      setError('Confirma tu contraseña actual para cambiar el correo.')
      return
    }

    setSaving(true)
    try {
      const account = await updateAccount({
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        email: normalizedEmail,
        ...(changedEmail ? { password } : {}),
      })
      updateUser({
        nombres: account.nombres,
        apellidos: account.apellidos,
        correo: account.email,
        telefono: account.telefono,
        pais: account.pais,
        ciudad: account.ciudad,
      })
      if (changedEmail && !account.email_verified) {
        await logout()
        navigate('/login', { replace: true })
        return
      }
      navigate('/app/configuracion')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No pudimos guardar los cambios.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <AdminPageHeader
        title="Mi cuenta"
        description="Actualiza tus datos de acceso como administrador."
        actions={
          <Link className="admin-button admin-button--secondary admin-button--md" to="/app/configuracion">
            <ArrowLeft aria-hidden="true" size={16} />
            Configuración
          </Link>
        }
      />
      <AdminCard className="mt-5 p-4">
        <form onSubmit={(event) => void save(event)}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="form-field">
              <label htmlFor={idFor('nombres')}>Nombres</label>
              <input id={idFor('nombres')} value={nombres} onChange={(event) => setNombres(event.target.value)} />
            </div>
            <div className="form-field">
              <label htmlFor={idFor('apellidos')}>Apellidos</label>
              <input id={idFor('apellidos')} value={apellidos} onChange={(event) => setApellidos(event.target.value)} />
            </div>
            <div className="form-field md:col-span-2">
              <label htmlFor={idFor('correo')}>Correo electrónico</label>
              <input id={idFor('correo')} type="email" value={correo} onChange={(event) => setCorreo(event.target.value)} />
            </div>
          </div>
          {emailChanged && (
            <div className="form-field mt-4 max-w-sm">
              <label htmlFor={idFor('current-password')}>Contraseña actual para confirmar el cambio de correo</label>
              <input
                id={idFor('current-password')}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-sm font-semibold text-destructive">{error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <AdminButton variant="primary" type="submit" disabled={saving}>
              <Save aria-hidden="true" size={16} />
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </AdminButton>
          </div>
        </form>
      </AdminCard>
    </>
  )
}
