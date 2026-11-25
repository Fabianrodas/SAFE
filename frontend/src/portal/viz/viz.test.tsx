import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as viz from './index'
import { StubViz } from './core/StubViz'

const COMPONENTES = [
  'KpiTile', 'Sparkline', 'TrendChart', 'ProgressRing', 'HealthHero', 'SemaforoHeatmap',
  'BulletIndicator', 'FactorBars', 'SmallMultiples', 'DumbbellChart', 'DataTable',
  'WaterfallChart', 'DivergingBars', 'StackedBar100', 'RangeTabs', 'ObligacionesTimeline', 'UsageMeter',
] as const

describe('contrato de la capa viz', () => {
  it('exporta los 17 componentes acordados', () => {
    for (const nombre of COMPONENTES) {
      expect(typeof viz[nombre], nombre).toBe('function')
    }
  })
})

describe('ChartFrame', () => {
  const dibujo = () => <svg data-testid="dibujo" />

  it('dibuja con el ancho medido y muestra la leyenda con 2 series', () => {
    render(
      <viz.ChartFrame
        titulo="Ingresos y gastos"
        leyenda={[{ id: 'i', nombre: 'Ingresos', color: 'series-1' }, { id: 'g', nombre: 'Gastos', color: 'series-2' }]}
      >
        {dibujo}
      </viz.ChartFrame>,
    )
    expect(screen.getByRole('region', { name: 'Ingresos y gastos' })).toBeInTheDocument()
    expect(screen.getByTestId('dibujo')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Leyenda' })).toHaveTextContent('IngresosGastos')
  })

  it('no muestra leyenda con una sola serie', () => {
    render(<viz.ChartFrame titulo="Liquidez" leyenda={[{ id: 'l', nombre: 'Liquidez', color: 'series-1' }]}>{dibujo}</viz.ChartFrame>)
    expect(screen.queryByRole('list', { name: 'Leyenda' })).not.toBeInTheDocument()
  })

  it('reserva el espacio con un skeleton mientras carga', () => {
    render(<viz.ChartFrame titulo="Ingresos" cargando>{dibujo}</viz.ChartFrame>)
    expect(screen.getByRole('status', { name: 'Cargando gráfico' })).toBeInTheDocument()
    expect(screen.queryByTestId('dibujo')).not.toBeInTheDocument()
  })

  it('muestra el error con un reintento que funciona', async () => {
    const onReintentar = vi.fn()
    render(<viz.ChartFrame titulo="Ingresos" error="No pudimos cargar los ingresos." onReintentar={onReintentar}>{dibujo}</viz.ChartFrame>)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar los ingresos.')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onReintentar).toHaveBeenCalledOnce()
  })

  it('muestra el estado vacío en lugar de un eje sin datos', () => {
    render(<viz.ChartFrame titulo="Ingresos" vacio mensajeVacio="Confirma otro periodo.">{dibujo}</viz.ChartFrame>)
    expect(screen.getByRole('status')).toHaveTextContent('Confirma otro periodo.')
  })

  it('alterna entre gráfico y tabla equivalente', async () => {
    render(
      <viz.ChartFrame
        titulo="Ingresos"
        tabla={<viz.ChartDataTable caption="Ingresos por mes" periodos={['2026-10-01']} series={[{ id: 'i', nombre: 'Ingresos', valores: [52200] }]} unidad="MONEDA" />}
      >
        {dibujo}
      </viz.ChartFrame>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Ver tabla' }))
    expect(screen.getByRole('table', { name: 'Ingresos por mes' })).toHaveTextContent('$52.200')
    expect(screen.queryByTestId('dibujo')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver gráfico' }))
    expect(screen.getByTestId('dibujo')).toBeInTheDocument()
  })
})

describe('stubs', () => {
  it('reservan espacio y nombran a su dueño mientras no estén terminados', () => {
    render(<StubViz nombre="KpiTile" dueno="Persona A" alto={132} />)
    expect(screen.getByRole('img', { name: 'KpiTile: en construcción' })).toHaveTextContent('Persona A')
  })
})
