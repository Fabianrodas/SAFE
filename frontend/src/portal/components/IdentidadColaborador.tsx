import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { useOwnCollaboratorProfile } from '@/portal/colaborador/perfil/use-own-collaborator-profile'

/**
 * Identidad del colaborador en la barra superior: avatar, nombre y profesión, en el mismo lugar
 * donde Empresa muestra su empresa activa. Sin perfil aprobado, indica que la postulación sigue abierta.
 */
export function IdentidadColaborador() {
  const { user } = useAuth()
  const { profile, isLoading } = useOwnCollaboratorProfile()

  if (!user) return null

  const nombre = profile ? `${profile.nombres} ${profile.apellidos}` : `${user.nombres} ${user.apellidos}`
  const detalle = isLoading ? 'Cargando perfil…' : profile?.profesion.trim() || 'Perfil por completar'

  return (
    <Link
      to="/app/perfil"
      aria-label={`Tu perfil: ${nombre}`}
      className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 sm:max-w-[300px] sm:flex-none"
    >
      <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy-100 text-[12px] font-bold text-navy-700">
        {user.iniciales}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-semibold text-ink-900">{nombre}</span>
        <span className="block truncate text-[12px] text-ink-500">{detalle}</span>
      </span>
    </Link>
  )
}
