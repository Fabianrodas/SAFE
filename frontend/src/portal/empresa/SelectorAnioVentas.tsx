import { fechaActualEcuadorIso } from './registrar/wizard'

const ANIO_MINIMO = 2000

interface SelectorAnioVentasProps {
  id: string
  value: string
  onChange: (anio: string) => void
  className?: string
}

/** Lista de años (del actual en Ecuador hacia atrás) para no tener que escribir el ejercicio a mano. */
export function SelectorAnioVentas({ id, value, onChange, className = '' }: SelectorAnioVentasProps) {
  const actual = Number(fechaActualEcuadorIso().slice(0, 4))
  const anios = Array.from({ length: actual - ANIO_MINIMO + 1 }, (_, i) => String(actual - i))
  // Conserva un valor guardado fuera del rango para no perderlo al editar.
  if (value && !anios.includes(value)) anios.push(value)
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`flex h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-ink-900 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 focus-visible:border-navy-500 ${className}`}
    >
      <option value="">Selecciona el año</option>
      {anios.map((anio) => (
        <option key={anio} value={anio}>
          {anio}
        </option>
      ))}
    </select>
  )
}
