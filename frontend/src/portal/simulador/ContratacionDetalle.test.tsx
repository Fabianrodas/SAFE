import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CompanySimulation } from '@/api/simulations'
import detalleJson from './detalle-contratacion.fixture.json'
import { opcionesDe } from './opciones'
import { ResultadosSimulacion } from './ResultadosSimulacion'

vi.mock('@/portal/components/AyudaInfo', () => ({ AyudaInfo: () => null }))
vi.mock('@/portal/viz/core/useElementSize', () => ({ useElementSize: () => ({ ref: { current: null }, ancho: 600, alto: 220 }) }))

/** Salida real del cálculo del servidor: 24 meses, aporte asumido y décimos acumulados. */
const detalle = detalleJson as unknown as NonNullable<CompanySimulation['detalle_mensual']>
type Parcial = Partial<NonNullable<CompanySimulation['detalle_mensual']>>

const entrada = (codigo: string, nombre: string, value: string, unidad: string | null = null) => ({
  id: codigo, codigo, nombre, tipo_dato: 'NUMERO', unidad, value, valor_minimo: '0', valor_maximo: null, obligatoria: true,
})

function simulacion(cambios: Parcial | null = {}): CompanySimulation {
  return {
    id: 'sim', empresa_id: 'e', escenario_id: 's', codigo_escenario: 'CONTRATACION_PERSONAL',
    nombre_escenario: 'Contratación de personal', categoria_escenario: 'LABORAL',
    created_at: '2026-12-16T12:00:00Z', completed_at: '2026-12-16T12:00:00Z',
    inputs: [
      entrada('mesesSimular', 'Meses a simular', '24', 'meses'),
      entrada('aporteAsumidoEmpresa', 'Aporte personal al IESS', '1.0000'),
      entrada('inicioEnMeses', 'Mes de ingreso', '1.0000', 'meses'),
    ],
    results: [], parametros_sistema: [], base_financiera: null,
    detalle_mensual: cambios && { ...detalle, ...cambios },
    baseline_comparison_status: 'NOT_CONFIGURED', baseline_comparison: null, disclaimer: 'Orientativo.',
  } as unknown as CompanySimulation
}

const mostrar = (cambios?: Parcial | null) =>
  render(<ResultadosSimulacion simulacion={simulacion(cambios)} onVolver={() => {}} />)

describe('detalle de contratación', () => {
  it('separa los años y muestra el salto de los fondos de reserva', () => {
    mostrar()
    const tabla = screen.getByRole('table', { name: 'Costo por rubro y año simulado' })
    const fondos = within(within(tabla).getByRole('rowheader', { name: 'Fondos de reserva' }).closest('tr')!)
    expect(fondos.getAllByRole('cell').slice(0, 3).map((celda) => celda.textContent)).toEqual(['$0', '$527,34', '$527,34'])
    expect(within(tabla).getByRole('rowheader', { name: 'Aporte personal que asume la empresa' })).toBeInTheDocument()
    expect(screen.getByText(/empiezan en el mes 13 \(enero de 2028\)/)).toBeInTheDocument()
  })

  it('explica los fondos que aún no corresponden en un año', () => {
    mostrar({ calendario: detalle.calendario.slice(0, 12), total_por_anio: detalle.total_por_anio.slice(0, 1) })
    expect(screen.getByText(/En este periodo no se pagan/)).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: /Año 1/ })).not.toBeInTheDocument()
  })

  it('señala los picos de pago y permite ver cada mes en una tabla', () => {
    mostrar()
    const calendario = within(screen.getByRole('region', { name: 'Dinero que necesitas cada mes' }))
    const picos = within(calendario.getByRole('heading', { name: 'Meses con pagos adicionales' }).parentElement!)
    expect(picos.getByText('Diciembre de 2027')).toBeInTheDocument()
    expect(picos.getByText('Marzo de 2028')).toBeInTheDocument()
    expect(calendario.getByText(/hasta el 15 de marzo/)).toBeInTheDocument()
    fireEvent.click(calendario.getByRole('button', { name: 'Ver tabla' }))
    expect(calendario.getByRole('table', { name: 'Pagos por mes' })).toBeInTheDocument()
  })

  it('agrupa los aportes en una sola planilla del IESS por el 21,60 % del sueldo', () => {
    mostrar()
    expect(screen.queryByText(/Planilla del IESS/)).not.toBeInTheDocument() // enero: se paga al mes siguiente
    fireEvent.click(screen.getByRole('button', { name: /^Febrero de 2027/ }))
    expect(screen.getByText('Planilla del IESS (un solo pago)').parentElement).toHaveTextContent('$104,11')
    const planilla = within(screen.getByRole('list', { name: 'Planilla del IESS' }))
    expect(planilla.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Aporte patronal al IESS$53,74', 'IECE y SECAP$4,82', 'Aporte personal que asume la empresa$45,55',
    ])
  })

  it('indica el mes de recuperación o que no se recupera', () => {
    const { unmount } = mostrar({ mes_recuperacion: 4 })
    expect(screen.getByText('Mes 4')).toBeInTheDocument()
    unmount()
    mostrar({ mes_recuperacion: null })
    expect(screen.getByText('No se recupera')).toBeInTheDocument()
  })

  it('avisa si la región se estimó y muestra las opciones por su nombre', () => {
    mostrar({ region: 'SIERRA', region_estimada: true })
    expect(screen.getByText(/no tiene una provincia registrada/)).toBeInTheDocument()
    expect(screen.getByText('Lo asume la empresa')).toBeInTheDocument()
    const ingreso = screen.getByText('Mes de ingreso').parentElement!
    expect(within(ingreso).getByText('Enero de 2027')).toBeInTheDocument()
  })

  it('mantiene las simulaciones anteriores sin detalle', () => {
    mostrar(null)
    expect(screen.getByText('Periodo simulado')).toBeInTheDocument()
    expect(screen.queryByText('Desglose por rubros')).not.toBeInTheDocument()
  })

  it('cuenta el mes de ingreso con la fecha de Ecuador', () => {
    // 1 de enero 03:00 UTC todavía es 31 de diciembre en Ecuador.
    const opciones = opcionesDe('inicioEnMeses', new Date('2027-01-01T03:00:00Z'))!
    expect(opciones[0]).toEqual({ valor: '1', etiqueta: 'Enero de 2027' })
    expect(opciones).toHaveLength(12)
  })
})
