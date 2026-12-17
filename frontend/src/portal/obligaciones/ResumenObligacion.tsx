import { BellRing, CalendarClock, CircleCheck, MapPin } from 'lucide-react'
import type { EstadoObligacion, ObligacionEmpresa } from '@/portal/types'
import { formatValor } from '@/portal/viz'
import { diasHasta } from './calculo'
import { ContadorDias } from './ContadorDias'
import { formatFecha } from './formato'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_OBLIGACIONES } from './ayudas-campos'
import { etiquetaMonto, montoConfirmado } from './montos'

const TONO: Record<EstadoObligacion, string> = {
  VENCIDA: 'text-destructive',
  PROXIMA: 'text-amber-deep',
  PENDIENTE: 'text-ink-900',
  CUMPLIDA: 'text-navy-700',
  NO_APLICA: 'text-ink-500',
}

function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/**
 * Cabecera del detalle: cuánto falta, dónde está hoy en la vida de la obligación
 * (cierre del periodo → recordatorio → fecha límite) y cuánto pesa el monto sobre su base.
 */
export function ResumenObligacion({
  obligacion,
  estado,
  hoy,
  anterior,
}: {
  obligacion: ObligacionEmpresa
  estado: EstadoObligacion
  hoy: string
  anterior?: ObligacionEmpresa
}) {
  const dias = diasHasta(obligacion.fechaLimite, hoy)
  const fechaNoVerificada = obligacion.estadoCalculo === 'LEGACY_SIN_VERSION'
  const etiquetaFecha = fechaNoVerificada ? 'Fecha referencial' : 'Fecha límite'
  const recordatorio = obligacion.recordatorioActivo ? sumarDias(obligacion.fechaLimite, -(obligacion.diasAnticipacion ?? 7)) : null
  const inicio = sumarDias(obligacion.fechaLimite, -21)
  const fin = sumarDias(hoy > obligacion.fechaLimite ? hoy : obligacion.fechaLimite, 4)
  const total = Math.max(1, diasHasta(fin, inicio))
  const pos = (iso: string) => Math.min(100, Math.max(0, (diasHasta(iso, inicio) / total) * 100))
  const vencida = dias < 0 && estado !== 'CUMPLIDA'
  const hitos = [
    ...(recordatorio ? [{ id: 'recordatorio', fecha: recordatorio, etiqueta: 'Recordatorio', icon: BellRing }] : []),
    { id: 'limite', fecha: obligacion.fechaLimite, etiqueta: etiquetaFecha, icon: CalendarClock },
  ]
  const monto = montoConfirmado(obligacion)
  const base = obligacion.baseCalculo
  const montoAnterior = anterior ? montoConfirmado(anterior) : undefined
  const tasa = monto !== undefined && base !== undefined && base > 0 ? monto / base : null
  const variacion = monto !== undefined && montoAnterior !== undefined && montoAnterior > 0
    ? (monto - montoAnterior) / montoAnterior
    : null

  return (
    <section aria-label="Resumen de la obligación" className="grid grid-cols-1 overflow-hidden rounded-xl border border-line bg-card lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="flex flex-col justify-center gap-1 p-5 lg:border-r lg:border-line/70">
        <p className="text-[13px] font-semibold text-ink-500">
          {estado === 'CUMPLIDA' ? 'Cumplida el' : dias < 0 ? 'Vencida hace' : dias === 0 ? 'Vence' : 'Vence en'}
        </p>
        <p className={`font-display text-[36px] font-semibold leading-none ${TONO[estado]}`}>
          {estado === 'CUMPLIDA'
            ? (obligacion.fechaCumplimiento ? formatFecha(obligacion.fechaCumplimiento) : '—')
            : dias === 0 ? 'Hoy' : <ContadorDias dias={Math.abs(dias)} />}
        </p>
        <p className="mt-1 text-[13px] text-ink-700">{etiquetaFecha}: {formatFecha(obligacion.fechaLimite)}</p>
      </div>

      <div className="flex flex-col justify-center gap-3 border-t border-line/70 p-5 lg:border-r lg:border-t-0">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-500">Dónde estás hoy<AyudaInfo tema="Línea de tiempo" texto={AYUDA_OBLIGACIONES.lineaTiempo} /></p>
        <div className="relative mx-2 h-12" aria-hidden="true">
          <span className="absolute inset-x-0 top-5 h-1.5 rounded-full bg-surface" />
          <span className="absolute left-0 top-5 h-1.5 rounded-l-full bg-navy-500/60" style={{ width: `${pos(hoy < obligacion.fechaLimite ? hoy : obligacion.fechaLimite)}%` }} />
          {vencida && (
            <span className="absolute top-5 h-1.5 rounded-r-full bg-destructive/80" style={{ left: `${pos(obligacion.fechaLimite)}%`, width: `${pos(hoy) - pos(obligacion.fechaLimite)}%` }} />
          )}
          {hitos.map((h) => {
            const Icono = h.icon
            return (
              <span key={h.id} className="absolute top-2.5 -translate-x-1/2" style={{ left: `${pos(h.fecha)}%` }}>
                <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-card bg-ink-700 text-card">
                  <Icono className="h-3 w-3" />
                </span>
              </span>
            )
          })}
          <span className="absolute top-0 -translate-x-1/2" style={{ left: `${pos(hoy)}%` }}>
            <span className="flex flex-col items-center">
              <MapPin className="h-4 w-4 fill-navy-600 text-card" />
            </span>
          </span>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-700">
          {hitos.map((h) => (
            <li key={h.id}><span className="font-semibold text-ink-900">{h.etiqueta}:</span> {formatFecha(h.fecha)}</li>
          ))}
          <li><span className="font-semibold text-navy-700">Hoy:</span> {formatFecha(hoy)}</li>
          {vencida && <li className="font-semibold text-destructive">{Math.abs(dias)} {Math.abs(dias) === 1 ? 'día' : 'días'} de atraso</li>}
        </ul>
      </div>

      <div className="flex flex-col justify-center gap-2 border-t border-line/70 p-5 lg:border-t-0">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-500">Monto estimado<AyudaInfo tema="Monto estimado" texto={AYUDA_OBLIGACIONES.monto} /></p>
        <p className="num font-display text-[28px] font-semibold leading-none text-ink-900">
          {monto === undefined ? etiquetaMonto(obligacion) : formatValor(monto, 'MONEDA', { centavos: true })}
        </p>
        {tasa !== null && base !== undefined && (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-surface" aria-hidden="true">
              <span className="block h-full rounded-full bg-series-2" style={{ width: `${Math.min(100, tasa * 100)}%` }} />
            </div>
            <p className="text-[12px] text-ink-700">{formatValor(tasa, 'PORCENTAJE')} de una base de {formatValor(base, 'MONEDA')}</p>
          </>
        )}
        {variacion !== null && (
          <p className="text-[12px] text-ink-500">
            {variacion === 0 ? 'Igual que el año anterior' : `${variacion > 0 ? '+' : '−'}${formatValor(Math.abs(variacion), 'PORCENTAJE')} frente al mismo periodo del año anterior`}
          </p>
        )}
        {estado === 'CUMPLIDA' && (
          <p className="inline-flex items-center gap-1 text-[12px] font-semibold text-navy-700"><CircleCheck className="h-3.5 w-3.5" /> Registrada como cumplida</p>
        )}
      </div>
    </section>
  )
}
