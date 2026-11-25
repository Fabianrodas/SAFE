// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion, useReducedMotion } from 'motion/react'
import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react'
import type { UsageMeterProps } from '../types'
import { nivelUso } from './logica-c'

const NIVEL = {
  normal: { barra: 'bg-navy-600', texto: 'text-ink-500', icon: CircleCheck, mensaje: '' },
  cerca: { barra: 'bg-amber-brand', texto: 'text-amber-deep', icon: TriangleAlert, mensaje: 'Cerca del límite' },
  excedido: { barra: 'bg-destructive', texto: 'text-destructive', icon: OctagonAlert, mensaje: 'Límite superado' },
}

const entero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 })

/** Uso del plan frente a su límite. Ilimitado = sin barra, solo el conteo. */
export function UsageMeter({ etiqueta, usado, limite, unidad }: UsageMeterProps) {
  const reducir = useReducedMotion()
  const nivel = nivelUso(usado, limite)
  const sufijo = unidad ? ` ${unidad}` : ''
  if (nivel === 'ilimitado') {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2 text-[13px]">
          <span className="font-semibold text-ink-900">{etiqueta}</span>
          <span className="num text-ink-700">{entero.format(usado)}{sufijo} · Ilimitado</span>
        </div>
        <div className="h-2 rounded-full bg-surface" aria-hidden="true" />
      </div>
    )
  }
  const meta = NIVEL[nivel]
  const Icon = meta.icon
  const fraccion = limite! > 0 ? Math.min(1, usado / limite!) : 1
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-semibold text-ink-900">{etiqueta}</span>
        <span className="num text-ink-700">
          {entero.format(usado)} de {entero.format(limite!)}{sufijo}
        </span>
      </div>
      <div
        role="meter"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={limite!}
        aria-valuenow={Math.min(usado, limite!)}
        aria-valuetext={`${entero.format(usado)} de ${entero.format(limite!)}${sufijo}`}
        className="h-2 overflow-hidden rounded-full bg-surface"
      >
        <motion.div
          className={`h-full rounded-full ${meta.barra}`}
          style={{ width: `${fraccion * 100}%`, originX: 0 }}
          initial={reducir ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
        />
      </div>
      {meta.mensaje && (
        <p className={`inline-flex items-center gap-1 text-[12px] font-semibold ${meta.texto}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {meta.mensaje}
        </p>
      )}
    </div>
  )
}
