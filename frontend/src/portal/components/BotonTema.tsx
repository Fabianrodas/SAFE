import { motion, useReducedMotion } from 'motion/react'
import { useTemaPreferencia } from '@/portal/configuracion/useTemaPreferencia'

/**
 * Interruptor de modo oscuro de la barra superior, con el mismo estilo que alertas y
 * notificaciones: ícono de contraste que gira al cambiar de tema.
 */
export function BotonTema() {
  const [tema, setTema] = useTemaPreferencia()
  const reducir = useReducedMotion()
  const oscuro = tema === 'oscuro'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={oscuro}
      aria-label="Modo oscuro"
      title={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      onClick={() => setTema(oscuro ? 'claro' : 'oscuro')}
      className="relative grid h-11 w-11 place-items-center rounded-lg text-ink-700 transition-[background-color,color,transform] duration-[var(--dur-fast)] hover:bg-surface active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
    >
      <motion.svg
        viewBox="0 0 24 24"
        className="h-[19px] w-[19px]"
        aria-hidden="true"
        animate={{ rotate: oscuro ? 180 : 0 }}
        transition={reducir ? { duration: 0 } : { duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
      >
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" />
      </motion.svg>
    </button>
  )
}
