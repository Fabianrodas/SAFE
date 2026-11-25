import { Lock, Wifi } from 'lucide-react'
import type { PaymentMethod } from '@/api/public'
import { formatExpiracion } from './formato'

const ESTILO: Record<string, string> = {
  VISA: 'from-[#1a2f6b] via-[#23408f] to-[#2a6fc4]',
  MASTERCARD: 'from-[#2b2b2f] via-[#3d3a3a] to-[#7a4a2a]',
  AMEX: 'from-[#0f5f6b] via-[#137c87] to-[#2a9fb0]',
}

/**
 * Tarjeta guardada con la forma de una tarjeta física: marca, últimos 4 dígitos y vencimiento.
 * `compacta` reduce relleno y tipografía para mostrarla pequeña junto a otro contenido.
 */
export function TarjetaVisual({ metodo, compacta = false }: { metodo: PaymentMethod; compacta?: boolean }) {
  const marca = metodo.marca.toUpperCase()
  return (
    <div
      className={`relative aspect-[1.586] w-full overflow-hidden rounded-2xl bg-gradient-to-br text-white shadow-[var(--shadow-float)] ${compacta ? 'p-3' : 'p-5'} ${ESTILO[marca] ?? 'from-[#33415c] via-[#46557a] to-[#5c6f99]'}`}
      aria-label={`Tarjeta ${metodo.marca} terminada en ${metodo.ultimosCuatro}, vence ${formatExpiracion(metodo.mesExpiracion, metodo.anioExpiracion)}`}
      role="img"
    >
      <span aria-hidden="true" className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <span aria-hidden="true" className="absolute -bottom-16 -left-8 h-44 w-44 rounded-full bg-white/5" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <span aria-hidden="true" className={`rounded-md bg-gradient-to-br from-amber-200 to-amber-400 shadow-inner ${compacta ? 'h-5 w-7' : 'h-8 w-11'}`} />
          <span className={`font-bold italic tracking-wide ${compacta ? 'text-[13px]' : 'text-[18px]'}`}>{metodo.marca}</span>
        </div>
        <div className="flex items-center gap-2">
          <Wifi className={`rotate-90 opacity-80 ${compacta ? 'h-3 w-3' : 'h-4 w-4'}`} aria-hidden="true" />
          <span className={`num whitespace-nowrap font-semibold ${compacta ? 'text-[11px] tracking-[0.06em]' : 'text-[15px] tracking-[0.1em]'}`}>•••• •••• •••• {metodo.ultimosCuatro}</span>
        </div>
        <div className={`flex items-end justify-between ${compacta ? 'text-[10px]' : 'text-[12px]'}`}>
          <span>
            <span className={`block uppercase tracking-wide text-white/70 ${compacta ? 'text-[8px]' : 'text-[10px]'}`}>Vence</span>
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
