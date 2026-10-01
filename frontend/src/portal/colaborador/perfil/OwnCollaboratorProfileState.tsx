export function OwnCollaboratorProfileState({
  loading,
  error,
  onRetry,
}: {
  loading: boolean
  error: string | null
  onRetry: () => void
}) {
  if (loading) {
    return (
      <section className="surface-card p-6" role="status" aria-live="polite">
        Cargando tu perfil profesional…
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
