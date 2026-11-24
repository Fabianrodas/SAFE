import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { MarketplaceCompanyRequestDto } from '@/api/public'

const { request } = vi.hoisted(() => ({ request: {
  id: 'legacy-1',
  estado: 'ENVIADA',
  fecha_preferida: null,
  hora_preferida: null,
  descripcion: 'Solicitud heredada',
  monto_cotizado: null,
  moneda: 'USD',
  hold_expira_at: null,
  hold_vigente: false,
  created_at: '2026-11-08T10:00:00Z',
  fecha_respuesta: null,
  motivo_rechazo: null,
  contacto_liberado_at: null,
  profesional: { id: 'p-1', nombres: 'Ada', apellidos: 'Lovelace', profesion: 'Contadora', area_especializacion: 'Finanzas', zona_horaria: 'America/Guayaquil' },
  servicio: { id: null, nombre: null },
  pago: null,
  cita: null,
  contacto_profesional: null,
  resena: null,
} as unknown as MarketplaceCompanyRequestDto }))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ empresaActivaId: 'company-1', companyContextLoading: false, companyContextUnavailable: false }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMarketplaceRequests: vi.fn().mockResolvedValue({ items: [request], total: 1, page: 1, page_size: 10, total_pages: 1 }),
  getMarketplaceRequest: vi.fn().mockResolvedValue(request),
}))

import { MisSolicitudesMarketplaceScreen } from './MisSolicitudesMarketplaceScreen'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app/marketplace/solicitudes" element={<MisSolicitudesMarketplaceScreen />} />
        <Route path="/app/marketplace/solicitudes/:id" element={<MisSolicitudesMarketplaceScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}

// PROD-17: una solicitud sin fecha/hora/monto (flujo del colaborador o heredada) se muestra sin romper.
describe('MisSolicitudesMarketplaceScreen con datos opcionales vacíos', () => {
  it('lista la solicitud con fecha por coordinar y monto no disponible', async () => {
    renderAt('/app/marketplace/solicitudes')
    expect(await screen.findByText('Por coordinar')).toBeInTheDocument()
    expect(screen.getByText('Monto no disponible')).toBeInTheDocument()
  })

  it('el detalle tampoco falla', async () => {
    renderAt('/app/marketplace/solicitudes/legacy-1')
    expect(await screen.findByText('Por coordinar')).toBeInTheDocument()
  })

  it('identifies an expired payment hold and explains that the slot must be chosen again', async () => {
    Object.assign(request, {
      estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2026-11-08T10:10:00Z',
      hold_vigente: false,
    })
    renderAt('/app/marketplace/solicitudes/legacy-1')

    expect(await screen.findByText('Retención vencida')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/el horario volvió a estar disponible/i)
  })

  it('labels an expired payment hold in the request list', async () => {
    Object.assign(request, {
      estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2026-11-08T10:10:00Z',
      hold_vigente: false,
    })
    renderAt('/app/marketplace/solicitudes')

    expect(await screen.findByText('Retención vencida')).toBeInTheDocument()
  })
})
