import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PaymentMethod } from '@/api/public'
import { parseExpiracion, validarNuevoMetodo } from './calculo'
import { formatExpiracionCorta } from './formato'
import { Dialog } from '@/components/ui/dialog'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_PLAN } from './ayudas-campos'

type Props =
  | {
      modo: 'agregar'
      metodo?: undefined
      abierto: boolean
      onCerrar: () => void
      onAgregar: (data: { pan: string; cvc: string; month: number; year: number }) => Promise<void>
      onEditar?: never
    }
  | {
      modo: 'editar'
      metodo: PaymentMethod
      abierto: boolean
      onCerrar: () => void
      onEditar: (id: string, month: number, year: number) => Promise<void>
      onAgregar?: never
    }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 16 }, (_, i) => ANIO_ACTUAL + i)
const SELECT = 'min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-navy-500/40'

/** Las listas guardan "MM/AA" para reutilizar la validación existente. */
function componer(mes: string, anio: string): string {
  return mes || anio ? `${mes}/${anio}` : ''
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-1.5 text-xs font-semibold text-destructive">
      {message}
    </p>
  )
}

export function MetodoPagoModal(props: Props) {
  const { modo, metodo, abierto, onCerrar } = props

  const [numeroTarjeta, setNumeroTarjeta] = useState('')
  const [expiracion, setExpiracion] = useState(
    modo === 'editar' ? formatExpiracionCorta(metodo.mesExpiracion, metodo.anioExpiracion) : '',
  )
  const [cvc, setCvc] = useState('')
  const [errores, setErrores] = useState<{ numeroTarjeta?: string; expiracion?: string; cvc?: string }>({})
  const [errorServidor, setErrorServidor] = useState('')
  const [guardando, setGuardando] = useState(false)

  if (!abierto) return null

  const [mesSel = '', anioSel = ''] = expiracion.split('/')

  const guardar = async () => {
    setErrorServidor('')
    if (modo === 'editar') {
      const resultado = parseExpiracion(expiracion)
      if (resultado.error || resultado.mes === null || resultado.anio === null) {
        setErrores({ expiracion: resultado.error })
        return
      }
      setGuardando(true)
      try {
        await props.onEditar(metodo.id, resultado.mes, resultado.anio)
        onCerrar()
      } catch {
        setErrorServidor('No pudimos actualizar la expiración. Intenta nuevamente.')
      } finally {
        setGuardando(false)
      }
      return
    }

    const resultado = validarNuevoMetodo({ numeroTarjeta, expiracion, cvc })
    if (
      Object.keys(resultado.errores).length > 0 ||
      resultado.mesExpiracion === null ||
      resultado.anioExpiracion === null
    ) {
      setErrores(resultado.errores)
      return
    }

    setGuardando(true)
    try {
      await props.onAgregar({
        pan: numeroTarjeta.replace(/\s+/g, ''),
        cvc,
        month: resultado.mesExpiracion,
        year: resultado.anioExpiracion,
      })
      onCerrar()
    } catch {
      setErrorServidor('No pudimos guardar el método de pago. Revisa los datos e intenta nuevamente.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} title={modo === 'editar' ? 'Editar expiración de la tarjeta' : 'Agregar método de pago'} className="max-w-[420px]">

      <div className="mt-4 space-y-3.5">
        {modo === 'agregar' && (
          <div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="mp-numero">Número de tarjeta</Label>
              <AyudaInfo tema="Número de tarjeta" texto={AYUDA_PLAN.tarjeta} />
            </div>
            <Input
              id="mp-numero"
              inputMode="numeric"
              autoComplete="cc-number"
              value={numeroTarjeta}
              onChange={(e) => setNumeroTarjeta(e.target.value)}
              placeholder="4111 1111 1111 1111"
              className="mt-1.5"
            />
            <FieldError message={errores.numeroTarjeta} />
          </div>
        )}
        <fieldset>
          <legend className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
            Expiración
            <AyudaInfo tema="Expiración" texto={AYUDA_PLAN.expiracion} />
          </legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2.5">
            <select
              id="mp-expiracion-mes"
              aria-label="Mes de expiración"
              value={mesSel}
              onChange={(e) => setExpiracion(componer(e.target.value, anioSel))}
              className={SELECT}
            >
              <option value="">Mes</option>
              {MESES.map((nombre, i) => (
                <option key={nombre} value={String(i + 1).padStart(2, '0')}>{String(i + 1).padStart(2, '0')} · {nombre}</option>
              ))}
            </select>
            <select
              id="mp-expiracion-anio"
              aria-label="Año de expiración"
              value={anioSel}
              onChange={(e) => setExpiracion(componer(mesSel, e.target.value))}
              className={SELECT}
            >
              <option value="">Año</option>
              {ANIOS.map((anio) => (
                <option key={anio} value={String(anio).slice(-2)}>{anio}</option>
              ))}
            </select>
          </div>
          <FieldError message={errores.expiracion} />
        </fieldset>
        {modo === 'agregar' && (
          <div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="mp-cvc">CVC</Label>
              <AyudaInfo tema="CVC" texto={AYUDA_PLAN.cvc} />
            </div>
            <Input
              id="mp-cvc"
              type="password"
              inputMode="numeric"
              autoComplete="cc-csc"
              value={cvc}
              onChange={(e) => setCvc(e.target.value)}
              placeholder="123"
              className="mt-1.5"
            />
            <FieldError message={errores.cvc} />
          </div>
        )}
      </div>

      {errorServidor && <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{errorServidor}</p>}

      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" disabled={guardando} onClick={onCerrar}>
          Cancelar
        </Button>
        <Button disabled={guardando} onClick={() => void guardar()}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </Dialog>
  )
}
