import { Lock, Wifi } from 'lucide-react'
import type { PaymentMethod } from '@/api/public'
import { formatExpiracion } from './formato'

const ESTILO: Record<string, string> = {
  VISA: 'from-[#1a2f6b] via-[#23408f] to-[#2a6fc4]',
  MASTERCARD: 'from-[#2b2b2f] via-[#3d3a3a] to-[#7a4a2a]',
  AMEX: 'from-[#0f5f6b] via-[#137c87] to-[#2a9fb0]',
}

/** Tarjeta guardada con la forma de una tarjeta física: marca, últimos 4 dígitos y vencimiento. */
export function TarjetaVisual({ metodo }: { metodo: PaymentMethod }) {
  const marca = metodo.marca.toUpperCase()
  return (
    <div
      className={`relative aspect-[1.586] w-full overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-[var(--shadow-float)] ${ESTILO[marca] ?? 'from-[#33415c] via-[#46557a] to-[#5c6f99]'}`}
      aria-label={`Tarjeta ${metodo.marca} terminada en ${metodo.ultimosCuatro}, vence ${formatExpiracion(metodo.mesExpiracion, metodo.anioExpiracion)}`}
      role="img"
    >
      <span aria-hidden="true" className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <span aria-hidden="true" className="absolute -bottom-16 -left-8 h-44 w-44 rounded-full bg-white/5" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <span aria-hidden="true" className="h-8 w-11 rounded-md bg-gradient-to-br from-amber-200 to-amber-400 shadow-inner" />
          <span className="text-[18px] font-bold italic tracking-wide">{metodo.marca}</span>
        </div>
        <div className="flex items-center gap-2">
          <Wifi className="h-4 w-4 rotate-90 opacity-80" aria-hidden="true" />
          <span className="num whitespace-nowrap text-[15px] font-semibold tracking-[0.1em]">•••• •••• •••• {metodo.ultimosCuatro}</span>
        </div>
        <div className="flex items-end justify-between text-[12px]">
          <span>
            <span className="block text-[10px] uppercase tracking-wide text-white/70">Vence</span>
            <span className="num font-semibold">{formatExpiracion(metodo.mesExpiracion, metodo.anioExpiracion)}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-white/80">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {metodo.tipo === 'Tarjeta de débito' ? 'Débito' : 'Crédito'}
          </span>
        </div>
      </div>
    </div>
  )
}
