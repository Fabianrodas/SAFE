import { EstadoInicialColaborador } from '@/portal/components/EstadoInicialColaborador'

/**
 * Estados previos a mostrar el perfil propio: carga, cuenta sin perfil activo (guía de postulación
 * con el título de la página, V1/V2) o un error recuperable con "Reintentar".
 */
export function OwnCollaboratorProfileState({
  loading,
  error,
  onRetry,
  sinPerfil = false,
  titulo,
}: {
  loading: boolean
  error: string | null
  onRetry: () => void
  sinPerfil?: boolean
  titulo: string
}) {
  if (loading) {
    return (
      <section className="surface-card p-6" role="status" aria-live="polite">
        Cargando tu perfil profesional…
      </section>
    )
  }
  if (sinPerfil) {
    return (
      <section className="flex flex-col gap-5">
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">{titulo}</h1>
        <EstadoInicialColaborador />
      </section>
    )
  }
  if (!error) return null
  return (
    <section className="surface-card p-6" role="alert">
      <p>{error}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 min-h-10 rounded-md bg-navy-700 px-4 text-sm font-semibold text-white"
      >
        Reintentar
      </button>
    </section>
  )
}
