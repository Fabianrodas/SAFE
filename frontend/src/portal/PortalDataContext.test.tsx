import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PortalDataProvider, usePortalData } from './PortalDataContext'

const { getOwnedCompanies, getCompanyDemoMarker } = vi.hoisted(() => ({
  getOwnedCompanies: vi.fn(),
  getCompanyDemoMarker: vi.fn(),
}))
vi.mock('@/api/public', () => ({ getOwnedCompanies, getCompanyDemoMarker }))
vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'EMPRESA', userId: 'empresa-usuario' } }),
}))

function InspectCompanyContext() {
  const { empresas, empresaActiva, registrosFinancieros, isReadOnlyTour, companyContextUnavailable } = usePortalData()
  return <>
    <p>Empresas: {empresas.length}</p>
    <p>Activa: {empresaActiva.id || 'ninguna'}</p>
    <p>Empresas con registros: {Object.keys(registrosFinancieros).length}</p>
    <p>{companyContextUnavailable ? 'Contexto no disponible' : isReadOnlyTour ? 'Tour' : 'Portal'}</p>
  </>
}

function renderContext() {
  render(<PortalDataProvider><InspectCompanyContext /></PortalDataProvider>)
}

describe('aislamiento del Tour en el contexto Empresa', () => {
  beforeEach(() => {
    getOwnedCompanies.mockReset()
    getCompanyDemoMarker.mockReset()
  })

  it('no presenta empresas ni registros ficticios durante la carga', () => {
    getOwnedCompanies.mockReturnValue(new Promise(() => {}))
    renderContext()
    expect(screen.getByText('Empresas: 0')).toBeInTheDocument()
    expect(screen.getByText('Activa: ninguna')).toBeInTheDocument()
    expect(screen.getByText('Empresas con registros: 0')).toBeInTheDocument()
  })

  it('conserva un contexto vacío si la API de empresas falla', async () => {
    getOwnedCompanies.mockRejectedValue(new Error('No disponible'))
    renderContext()
    expect(await screen.findByText('Contexto no disponible')).toBeInTheDocument()
    expect(screen.getByText('Activa: ninguna')).toBeInTheDocument()
    expect(screen.getByText('Empresas con registros: 0')).toBeInTheDocument()
  })

  it('carga las empresas de muestra si el servidor habilita el Tour de solo lectura', async () => {
    getOwnedCompanies.mockResolvedValue([])
    getCompanyDemoMarker.mockResolvedValue({ is_demo: true, read_only: true })
    renderContext()
    expect(await screen.findByText('Tour')).toBeInTheDocument()
    expect(screen.getByText('Activa: emp-1')).toBeInTheDocument()
  })
})
