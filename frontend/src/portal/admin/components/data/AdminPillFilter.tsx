import { etiqueta } from '@/portal/admin/lib/etiquetas'

/**
 * Filtro en píldoras, como en Mis solicitudes de Empresa: una opción activa a la vez,
 * con su conteo. Las opciones pueden ser códigos del backend; se muestran legibles.
 */
export function AdminPillFilter({ label, value, options, counts, onChange }: {
  label: string
  value: string
  options: string[]
  counts?: Record<string, number>
  onChange: (value: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const activa = option === value
        return (
          <button
            key={option}
            type="button"
            aria-pressed={activa}
            onClick={() => onChange(option)}
            className={activa ? 'admin-pill is-active' : 'admin-pill'}
          >
            {etiqueta(option)}
            {counts?.[option] !== undefined ? <span className="admin-pill__count">{counts[option]}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
