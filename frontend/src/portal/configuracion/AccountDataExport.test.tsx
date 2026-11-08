import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const { getAccountExportMock, descargarMock } = vi.hoisted(() => ({
  getAccountExportMock: vi.fn(),
  descargarMock: vi.fn(),
}))

vi.mock('@/api/public', () => ({ getAccountExport: getAccountExportMock }))
vi.mock('./descargarArchivo', () => ({ descargarArchivo: descargarMock }))

import { AccountDataExport } from './AccountDataExport'

describe('AccountDataExport', () => {
  beforeEach(() => {
    getAccountExportMock.mockResolvedValue(new Blob(['{}'], { type: 'application/json' }))
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('downloads the account JSON with a dated file name', async () => {
    render(<AccountDataExport />)
    fireEvent.click(screen.getByRole('button', { name: 'Exportar mis datos' }))
    expect(await screen.findByRole('status')).toHaveTextContent('La descarga comenzó.')
    expect(descargarMock).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^safe-cuenta-\d{4}-\d{2}-\d{2}\.json$/))
  })

  it('shows a recoverable error and allows retrying', async () => {
    getAccountExportMock.mockRejectedValueOnce(new Error('La exportación supera el tamaño máximo permitido.'))
    render(<AccountDataExport />)
    fireEvent.click(screen.getByRole('button', { name: 'Exportar mis datos' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('tamaño máximo')
    fireEvent.click(screen.getByRole('button', { name: 'Exportar mis datos' }))
    expect(await screen.findByRole('status')).toHaveTextContent('La descarga comenzó.')
    expect(getAccountExportMock).toHaveBeenCalledTimes(2)
  })

  it('stays disabled in read-only mode', () => {
    render(<AccountDataExport deshabilitado />)
    expect(screen.getByRole('button', { name: 'Exportar mis datos' })).toBeDisabled()
  })
})
