import { describe, expect, it } from 'vitest'
import { tituloParaRuta } from './titulos'

// Cada pantalla del portal necesita su propio título de pestaña; «SAFE Ecuador» es solo el respaldo.
const RUTAS_PORTAL = [
  '/app/dashboard', '/app/empresa', '/app/empresa/editar', '/app/financiero', '/app/financiero/nuevo', '/app/financiero/subir',
  '/app/financiero/comparar', '/app/financiero/abc', '/app/caja', '/app/indicadores', '/app/indicadores/principales',
  '/app/indicadores/todos', '/app/indicadores/comparar', '/app/obligaciones', '/app/obligaciones/abc', '/app/simulador',
  '/app/simulador/abc', '/app/marketplace', '/app/marketplace/abc', '/app/marketplace/solicitudes',
  '/app/marketplace/solicitudes/abc', '/app/plan', '/app/plan/suscripcion', '/app/plan/cambiar', '/app/plan/metodos-pago',
  '/app/plan/historial-pagos', '/app/configuracion', '/app/configuracion/cuenta', '/app/tutoriales', '/app/notificaciones',
  '/app/alertas',
]

describe('tituloParaRuta', () => {
  it.each(RUTAS_PORTAL)('da un título propio a %s', (ruta) => {
    expect(tituloParaRuta(ruta)).not.toBe('SAFE Ecuador')
  })

  it('titula la caja', () => {
    expect(tituloParaRuta('/app/caja')).toBe('Caja SAFE')
  })
})
