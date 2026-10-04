import type { PasoReserva } from './tipos'

const PASOS = [
  { numero: 1, label: 'Servicio' },
  { numero: 2, label: 'Fecha y hora' },
  { numero: 3, label: 'Confirmar' },
] as const

export function ProgresoReserva({ paso }: { paso: PasoReserva }) {
  return (
    <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Progreso de la solicitud">
      {PASOS.map((item) => {
        const completado = typeof paso === 'number' && paso > item.numero
        const activo = paso === item.numero
        return (
          <li
            key={item.numero}
            aria-current={activo ? 'step' : undefined}
            className="min-w-0"
          >
            <div
              className={[
                'h-1.5 rounded-full transition-colors',
                activo || completado ? 'bg-navy-600' : 'bg-line',
              ].join(' ')}
              aria-hidden="true"
            />
            <p
              className={[
                'mt-1.5 truncate text-[11px] font-medium',
                activo ? 'text-navy-700' : 'text-ink-500',
              ].join(' ')}
            >
              {item.numero}. {item.label}
            </p>
          </li>
        )
      })}
    </ol>
  )
}
