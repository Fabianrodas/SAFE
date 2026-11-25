import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useModoGuiado } from '@/portal/useModoGuiado'

const ANCHO = 264

/**
 * Círculo (i) del modo guiado: explica un campo o una función al pasar el cursor,
 * al enfocarlo con el teclado o al tocarlo. Solo aparece con el modo guiado activo.
 */
export function AyudaInfo({ tema, texto, className }: { tema: string; texto: string; className?: string }) {
  const activo = useModoGuiado()
  const reducir = useReducedMotion()
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [fijado, setFijado] = useState(false)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; arriba: boolean } | null>(null)

  useLayoutEffect(() => {
    if (!abierto || !boton.current) return
    const r = boton.current.getBoundingClientRect()
    const arriba = r.bottom + 160 > window.innerHeight
    const left = Math.min(Math.max(8, r.left + r.width / 2 - ANCHO / 2), window.innerWidth - ANCHO - 8)
    setPos(arriba ? { bottom: window.innerHeight - r.top + 8, left, arriba } : { top: r.bottom + 8, left, arriba })
  }, [abierto])

  useEffect(() => {
    if (!abierto) return
    const cerrar = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      if (e.type === 'pointerdown' && boton.current?.contains(e.target as Node)) return
      setAbierto(false)
      setFijado(false)
    }
    window.addEventListener('keydown', cerrar)
    window.addEventListener('pointerdown', cerrar)
    window.addEventListener('scroll', cerrar, true)
    return () => {
      window.removeEventListener('keydown', cerrar)
      window.removeEventListener('pointerdown', cerrar)
      window.removeEventListener('scroll', cerrar, true)
    }
  }, [abierto])

  if (!activo) return null

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={`Ayuda: ${tema}`}
        aria-expanded={abierto}
        aria-describedby={abierto ? id : undefined}
        onPointerEnter={() => setAbierto(true)}
        onPointerLeave={() => { if (!fijado) setAbierto(false) }}
        onFocus={() => setAbierto(true)}
        onBlur={() => { setAbierto(false); setFijado(false) }}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setFijado((f) => !f)
          setAbierto(true)
        }}
        className={cn(
          'inline-grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full align-middle text-ink-500 transition-colors duration-[var(--dur-fast)] hover:bg-navy-100 hover:text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40',
          className,
        )}
      >
        <Info className="h-[15px] w-[15px]" aria-hidden="true" />
      </button>
      {createPortal(
        <AnimatePresence>
          {abierto && pos && (
            <motion.span
              id={id}
              role="tooltip"
              initial={reducir ? false : { opacity: 0, y: pos.arriba ? 4 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
              className="pointer-events-none fixed z-[80] block rounded-lg bg-ink-900 px-3 py-2.5 text-left text-[12.5px] font-normal normal-case leading-relaxed tracking-normal text-white shadow-[var(--shadow-float)]"
              style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: ANCHO }}
            >
              <span className="mb-0.5 block text-[12px] font-semibold text-white/80">{tema}</span>
              {texto}
            </motion.span>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
