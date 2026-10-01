import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const { usePortalDataMock, getCompanyExportMock } = vi.hoisted(() => ({
  usePortalDataMock: vi.fn(),
  getCompanyExportMock: vi.fn(),
}))

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: usePortalDataMock }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCompanyExport: getCompanyExportMock,
}))

import { CompanyDataExport } from './CompanyDataExport'

const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')

beforeEach(() => {
  usePortalDataMock.mockReturnValue({
    empresaActiva: { id: 'company-1' },
    isReadOnlyTour: false,
    companyContextLoading: false,
    companyContextUnavailable: false,
  })
  getCompanyExportMock.mockResolvedValue(new Blob(['{}'], { type: 'application/json' }))
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn().mockReturnValue('blob:company-export'),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  if (originalCreateObjectURL) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL)
  else Reflect.deleteProperty(URL, 'createObjectURL')
  if (originalRevokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL)
  else Reflect.deleteProperty(URL, 'revokeObjectURL')
})

describe('CompanyDataExport', () => {
  it('downloads the selected export for the active company', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<CompanyDataExport />)

    fireEvent.change(screen.getByLabelText('Tipo de datos'), { target: { value: 'diagnostic' } })
    fireEvent.click(screen.getByRole('button', { name: 'Descargar JSON' }))

    await waitFor(() => expect(getCompanyExportMock).toHaveBeenCalledWith('company-1', 'diagnostic'))
    expect(click).toHaveBeenCalledOnce()
    expect(await screen.findByRole('status')).toHaveTextContent('La descarga comenzó.')
  })

  it('shows a recoverable error without creating a file', async () => {
    getCompanyExportMock.mockRejectedValue(new Error('Intenta nuevamente.'))
    const createObjectURL = URL.createObjectURL
    render(<CompanyDataExport />)

    fireEvent.click(screen.getByRole('button', { name: 'Descargar JSON' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Intenta nuevamente.')
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('does not export Tour data', () => {
    usePortalDataMock.mockReturnValue({
      empresaActiva: { id: 'tour-company' },
      isReadOnlyTour: true,
      companyContextLoading: false,
      companyContextUnavailable: false,
    })
    render(<CompanyDataExport />)

    expect(screen.getByRole('button', { name: 'Descargar JSON' })).toBeDisabled()
    expect(screen.getByText(/datos de Tour son de referencia y no se exportan/i)).toBeInTheDocument()
    expect(getCompanyExportMock).not.toHaveBeenCalled()
  })
})
