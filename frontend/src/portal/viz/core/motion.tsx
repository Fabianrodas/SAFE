/**
 * Primitivas de movimiento del portal empresa (dueña: Persona A).
 *
 * Reglas (Emil Kowalski + Apple HIG):
 *  - la animación explica un cambio; nunca bloquea ni retrasa la lectura del dato;
 *  - entradas con ease-out fuerte, solo transform y opacity;
 *  - con prefers-reduced-motion no hay desplazamiento ni conteo: el valor final aparece de inmediato.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useInView, useReducedMotion } from 'motion/react'

import { DURACION, EASE_OUT, PASO_ESCALONADO } from './motion-tokens'

/**
 * Aparece con un desplazamiento corto la primera vez que entra en pantalla.
 * `orden` escalona hermanos 40 ms cada uno.
 */
export function Reveal({
  children,
  orden = 0,
  className,
  as = 'div',
}: {
  children: ReactNode
  orden?: number
  className?: string
  as?: 'div' | 'section' | 'li'
}) {
  const reducir = useReducedMotion()
  const Componente = motion[as]
  if (reducir) {
    const Estatico = as
    return <Estatico className={className}>{children}</Estatico>
  }
  return (
    <Componente
      className={className}
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: DURACION.base * 1.5, ease: EASE_OUT, delay: orden * PASO_ESCALONADO }}
    >
      {children}
    </Componente>
  )
}

const SIN_OBSERVADOR = typeof IntersectionObserver === 'undefined'

/**
 * Número que cuenta hasta su valor al entrar en pantalla y entre cambios de dato.
 * Un solo nodo de texto: al terminar muestra exactamente `formatear(valor)`.
 * Sin IntersectionObserver o con movimiento reducido, muestra el valor final de inmediato.
 */
export function AnimatedNumber({
  valor,
  formatear,
  className,
}: {
  valor: number
  formatear: (valor: number) => string
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const enPantalla = useInView(ref, { once: true })
  const reducir = useReducedMotion()
  const estatico = Boolean(reducir) || SIN_OBSERVADOR
  const anterior = useRef<number | null>(null)
  const [mostrado, setMostrado] = useState<number>(0)

  useEffect(() => {
    if (estatico || !enPantalla) return
    const desde = anterior.current ?? 0
    anterior.current = valor
    const control = animate(desde, valor, {
      duration: DURACION.grafico,
      ease: EASE_OUT,
      onUpdate: setMostrado,
      onComplete: () => setMostrado(valor),
    })
    return () => control.stop()
  }, [valor, enPantalla, estatico])

  return (
    <span ref={ref} className={className}>
      {formatear(estatico ? valor : mostrado)}
    </span>
  )
}
