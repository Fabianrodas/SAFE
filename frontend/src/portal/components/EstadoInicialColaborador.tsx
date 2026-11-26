import { ClipboardCheck, FileText, Sparkles, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

type Paso = { icono: LucideIcon; titulo: string; detalle: string }

const PASOS: Paso[] = [
  { icono: FileText, titulo: 'Envía tu postulación', detalle: 'Tus datos profesionales, credenciales y CV.' },
  { icono: ClipboardCheck, titulo: 'SAFE la revisa', detalle: 'El equipo valida tu información y te avisa por correo.' },
  { icono: Sparkles, titulo: 'Activa tu perfil', detalle: 'Publicas tus servicios y horarios, y las empresas pueden contactarte.' },
]

/**
 * Estado inicial de una cuenta Colaborador sin perfil profesional activo (V1, V4, V7): en lugar de
 * un error técnico, explica en qué punto está y cómo avanzar. Lo usan Dashboard, Perfil, Solicitudes…
 */
export function EstadoInicialColaborador({
  titulo = 'Tu perfil profesional aún no está activo',
  descripcion = 'Cuando SAFE apruebe tu postulación, aquí verás tu actividad, tus solicitudes y tus citas.',
}: {
  titulo?: string
  descripcion?: string
}) {
  return (
    <section aria-labelledby="estado-inicial-titulo" className="rounded-2xl border border-line bg-card p-5 sm:p-7">
      <div className="flex max-w-[62ch] flex-col gap-1.5">
        <span className="w-fit rounded-full bg-amber-soft px-2.5 py-0.5 text-[12px] font-semibold text-amber-deep">
          Postulación pendiente
        </span>
        <h2 id="estado-inicial-titulo" className="mt-1 text-[20px] font-semibold leading-snug text-ink-900">{titulo}</h2>
        <p className="text-[14px] leading-relaxed text-ink-700">{descripcion}</p>
      </div>

      <ol className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        {PASOS.map(({ icono: Icono, titulo: tituloPaso, detalle }, indice) => (
          <li key={tituloPaso} className="flex items-start gap-3 rounded-xl border border-line bg-surface/60 p-4">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
              <Icono className="size-4.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-ink-500">Paso {indice + 1}</p>
              <p className="text-[14px] font-semibold text-ink-900">{tituloPaso}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-700">{detalle}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link
          to="/postulacion"
          className="inline-flex min-h-10 items-center rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-navy-700"
        >
          Ir a mi postulación
        </Link>
        <p className="text-[13px] text-ink-500">¿Ya postulaste? Te avisaremos por correo cuando se apruebe.</p>
      </div>
    </section>
  )
}
