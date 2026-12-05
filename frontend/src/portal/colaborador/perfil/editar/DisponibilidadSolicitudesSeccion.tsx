import { Switch } from '@/components/ui/switch'
import { Card } from '@/portal/components/Card'
import { formatEstadoDisponibilidad } from '@/portal/colaborador/formato'
import type { FormularioPerfil } from './formulario'

export function DisponibilidadSolicitudesSeccion({
  estado,
  onToggle,
}: {
  estado: FormularioPerfil['estadoDisponibilidad']
  onToggle: () => void
}) {
  return (
    <Card
      as="section"
      aria-labelledby="disponibilidad-solicitudes-titulo"
      className="sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="disponibilidad-solicitudes-titulo" className="text-[16px] font-semibold text-ink-900">
              Disponible para nuevas solicitudes
            </h2>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                estado === 'DISPONIBLE'
                  ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
                  : 'bg-surface text-ink-700'
              }`}
            >
              {formatEstadoDisponibilidad(estado)}
            </span>
          </div>
          <p className="mt-1.5 max-w-[70ch] text-[13px] leading-relaxed text-ink-500">
            Al activarla, tu perfil profesional será visible en el marketplace y podrás recibir solicitudes.
            Necesitas al menos un servicio activo y un horario guardado. Si indicaste horarios al postularte, se conservan como
            referencia, pero aún no están cargados aquí. Ingresa y guarda los días, horarios y modalidad que ofrecerás;
            la postulación no activa solicitudes automáticamente. Puedes desactivarla cuando quieras.
          </p>
        </div>
        <Switch
          checked={estado === 'DISPONIBLE'}
          onCheckedChange={onToggle}
          label="Disponible para nuevas solicitudes"
          className="h-11 w-[66px] [&>span]:left-1.5 [&>span]:top-[11px] [&[aria-checked=true]>span]:translate-x-7"
        />
      </div>
    </Card>
  )
}
