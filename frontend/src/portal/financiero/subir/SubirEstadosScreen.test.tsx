import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { previewFinancialImport, saveFinancialImport, type FinancialImportPreview } from '@/api/public'
import { GRUPOS } from './modelo'
import { SubirEstadosScreen } from './SubirEstadosScreen'

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => ({ empresaActiva: { id: 'empresa-1' } }) }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  previewFinancialImport: vi.fn(),
  saveFinancialImport: vi.fn(),
}))

const RUBROS = GRUPOS.flatMap((grupo) => grupo.rubros.map((rubro) => rubro.codigo))
const valores = { ...Object.fromEntries(RUBROS.map((codigo) => [codigo, '0.00'])), EFECTIVO: '10.00', CAPITAL_SOCIAL: '10.00' }
const cuenta = (clave: string, concepto: string | null): FinancialImportPreview['cuentas'][number] => ({
  clave, codigo: '', nombre: clave, estado_financiero: 'BALANCE', concepto, origen: concepto ? 'NOMBRE' : null,
  sugerencia: concepto ? null : 'OTROS_ACTIVOS_CORRIENTES', valor: '5.00',
})
const mes = (periodo: string, cambios = {}): FinancialImportPreview['meses'][number] => ({
  periodo, cerrado: true, registro: 'NINGUNO', valores, valores_guardados: {}, utilidad_leida: null,
  utilidad_archivo: null, meses_previos_faltantes: [], ...cambios,
})
const vista = (cambios: Partial<FinancialImportPreview> = {}): FinancialImportPreview => ({
  preguntas: [], parece_acumulado: false, tiene_balance: true, tiene_resultados: true, inventarios_en_otros: false,
  rubros: RUBROS, advertencias: [], cuentas: [cuenta('Bancos', 'EFECTIVO')], meses: [mes('2026-09-01')], ...cambios,
})

const archivo = (nombre: string) => new File(['x'], nombre)
function elegir(...archivos: File[]) {
  fireEvent.change(screen.getByLabelText('Elegir archivos'), { target: { files: archivos } })
}
async function leer() {
  render(<MemoryRouter><SubirEstadosScreen /></MemoryRouter>)
  elegir(archivo('balance.xlsx'))
  fireEvent.click(screen.getByRole('button', { name: 'Leer archivo' }))
  await screen.findByRole('heading', { name: 'Antes de seguir, confirma esto' })
}

describe('SubirEstadosScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(previewFinancialImport).mockResolvedValue(vista())
    vi.mocked(saveFinancialImport).mockResolvedValue({ borradores: [], confirmados: ['2026-09-01'] })
  })

  it('rechaza formatos que no puede leer sin enviarlos', () => {
    render(<MemoryRouter><SubirEstadosScreen /></MemoryRouter>)
    elegir(archivo('balance.pdf'))
    expect(screen.getByRole('alert')).toHaveTextContent('«balance.pdf» no se puede leer')
    elegir(archivo('a.csv'), archivo('b.csv'), archivo('c.csv'))
    expect(screen.getByRole('alert')).toHaveTextContent('hasta 2 archivos')
    expect(previewFinancialImport).not.toHaveBeenCalled()
  })

  it('no deja guardar hasta saber si es mensual o acumulado', async () => {
    await leer()
    expect(screen.queryByRole('button', { name: /Guardar/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Solo lo del mes/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar y confirmar 1 mes listo' }))
    expect(await screen.findByRole('heading', { name: 'Tus datos están guardados' })).toBeInTheDocument()
    expect(previewFinancialImport).toHaveBeenLastCalledWith('empresa-1', [expect.any(File)], { acumulado: false })
    expect(saveFinancialImport).toHaveBeenCalledWith('empresa-1', {
      meses: [{ periodo: '2026-09-01', valores }], confirmar: ['2026-09-01'], asignaciones: [],
    })
  })

  it('asigna una cuenta desconocida y la recuerda al guardar', async () => {
    vi.mocked(previewFinancialImport).mockImplementation(async (_, __, opciones) => vista({
      cuentas: [cuenta('Fideicomiso', opciones.asignaciones?.Fideicomiso ?? null)],
    }))
    await leer()
    fireEvent.click(screen.getByRole('radio', { name: /Solo lo del mes/ }))
    expect(await screen.findByText('1 cuenta por asignar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Guardar y confirmar 0 meses/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Usar Otros activos corrientes' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar y confirmar 1 mes listo' }))
    await waitFor(() => expect(saveFinancialImport).toHaveBeenCalled())
    expect(vi.mocked(saveFinancialImport).mock.calls[0]![1].asignaciones).toEqual([
      { clave: 'Fideicomiso', nombre: 'Fideicomiso', concepto: 'OTROS_ACTIVOS_CORRIENTES' },
    ])
  })

  it('deja sin marcar lo confirmado y separa listos de borradores', async () => {
    vi.mocked(previewFinancialImport).mockResolvedValue(vista({
      tiene_resultados: false, preguntas: ['PERIODO'],
      meses: [mes('2026-08-01', { registro: 'VIGENTE' }), mes('2026-09-01'), mes('2026-10-01', { valores: { ...valores, EFECTIVO: '90.00' } })],
    }))
    await leer()
    vi.mocked(previewFinancialImport).mockResolvedValue(vista({
      tiene_resultados: false,
      meses: [mes('2026-08-01', { registro: 'VIGENTE' }), mes('2026-09-01'), mes('2026-10-01', { valores: { ...valores, EFECTIVO: '90.00' } })],
    }))
    fireEvent.change(screen.getByLabelText('¿De qué mes es la información?'), { target: { value: '2026-09' } })
    expect(await screen.findByRole('checkbox', { name: 'Guardar Agosto de 2026' })).not.toBeChecked()
    expect(screen.getByText('El balance no cuadra')).toBeInTheDocument()
    expect(screen.getByText(/Si confirmas, Octubre de 2026 quedará en borrador/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Revisar Octubre de 2026' }))
    fireEvent.change(within(screen.getByRole('group', { name: 'Activo' })).getByLabelText('Efectivo y equivalentes'), { target: { value: '10' } })
    expect(screen.getByRole('button', { name: 'Guardar y confirmar 2 meses listos' })).toBeEnabled()
  })

  it('exige aceptar en cero lo que el archivo no trae', async () => {
    vi.mocked(previewFinancialImport).mockResolvedValue(vista({ meses: [mes('2026-09-01', { valores: { ...valores, INVENTARIOS: undefined } })] }))
    await leer()
    fireEvent.click(screen.getByRole('radio', { name: /Solo lo del mes/ }))
    expect(await screen.findByText('Falta Inventarios')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /Poner en 0/ }))
    expect(screen.getByText('Listo')).toBeInTheDocument()
  })

  it('muestra el motivo del servidor y conserva la revisión si falla el guardado', async () => {
    vi.mocked(saveFinancialImport).mockRejectedValue(new Error('09/2026: El balance supera la tolerancia.'))
    await leer()
    fireEvent.click(screen.getByRole('radio', { name: /Solo lo del mes/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar 1 mes como borrador' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('09/2026: El balance supera la tolerancia.')
    expect(screen.getByRole('heading', { name: 'Revisa cada mes' })).toBeInTheDocument()
  })
})
