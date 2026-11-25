import { useEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'motion/react'

/** "12 días" que cuenta desde 0 al montar; con movimiento reducido aparece el número final. */
export function ContadorDias({ dias }: { dias: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reducir = useReducedMotion()
  const texto = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`

  useEffect(() => {
    const el = ref.current
    if (!el || reducir) return
    const control = animate(0, dias, {
      duration: 0.6,
      ease: [0.23, 1, 0.32, 1],
      onUpdate: (v) => { el.textContent = texto(Math.round(v)) },
    })
    return () => control.stop()
  }, [dias, reducir])

  return <span ref={ref} className="num">{texto(dias)}</span>
}
