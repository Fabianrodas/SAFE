import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, type MarketplaceCompanyRequestDto, type MarketplacePaymentStatusResponse } from '@/api/public'

const mocks = vi.hoisted(() => ({ request: {
  id: 'legacy-1',
  estado: 'ENVIADA',
  fecha_preferida: null,
  hora_preferida: null,
  descripcion: 'Solicitud heredada',
  monto_cotizado: null,
  moneda: 'USD',
  hold_expira_at: null,
  hold_vigente: false,
  conflicto_horario: false,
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
} as unknown as MarketplaceCompanyRequestDto,
createCheckout: vi.fn(),
getPaymentStatus: vi.fn(),
  getRequests: vi.fn(),
simulatePayment: vi.fn(),
}))

const { request } = mocks

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ empresaActivaId: 'company-1', companyContextLoading: false, companyContextUnavailable: false }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  createMarketplaceCheckoutIntent: mocks.createCheckout,
  getMarketplacePaymentStatus: mocks.getPaymentStatus,
  getMarketplaceRequests: mocks.getRequests,
  getMarketplaceRequest: vi.fn().mockResolvedValue(mocks.request),
  simulateMarketplacePaymentEvent: mocks.simulatePayment,
}))

import { MisSolicitudesMarketplaceScreen } from './MisSolicitudesMarketplaceScreen'

beforeEach(() => {
  Object.assign(request, {
    estado: 'ENVIADA', hold_expira_at: null, hold_vigente: false,
    conflicto_horario: false, pago: null,
  })
  mocks.createCheckout.mockReset()
  mocks.getRequests.mockReset().mockResolvedValue({
    items: [mocks.request], total: 1, page: 1, page_size: 10, total_pages: 1,
  })
  mocks.getPaymentStatus.mockReset()
  mocks.simulatePayment.mockReset()
})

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

  it('explica el conflicto del turno y ofrece actualizar o buscar otro horario', async () => {
    Object.assign(request, { conflicto_horario: true })
    renderAt('/app/marketplace/solicitudes/legacy-1')

    expect(await screen.findByRole('alert')).toHaveTextContent(/no vuelvas a pagar/i)
    expect(screen.getByRole('button', { name: 'Actualizar estado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Buscar otro horario' })).toHaveAttribute(
      'href', '/app/marketplace',
    )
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
    expect(screen.queryByRole('button', { name: 'Continuar pago' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar pago' })).not.toBeInTheDocument()
  })

  it('confirma que el pago tardío fue devuelto cuando venció la retención', async () => {
    Object.assign(request, {
      estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2026-11-08T10:10:00Z',
      hold_vigente: false,
      pago: {
        id: 'payment-late', estado: 'REEMBOLSADO', monto: '45.00', moneda: 'USD',
        comision_porcentaje: '0.00', comision: '0.00', neto_profesional: '45.00',
        proveedor: 'SAFE_MOCK', fecha_intento: '2026-11-08T10:00:00Z',
        fecha_confirmacion: '2026-11-08T10:11:00Z', contacto_liberado_at: null,
      },
    })
    renderAt('/app/marketplace/solicitudes/legacy-1')

    expect(await screen.findByText(/la devolución quedó registrada/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continuar pago' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar pago' })).not.toBeInTheDocument()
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

  it('vuelve a consultar el estado activo sin dejar la lista cargando', async () => {
    const user = userEvent.setup()
    renderAt('/app/marketplace/solicitudes')

    expect(await screen.findByText('Servicio profesional')).toBeInTheDocument()
    const todas = screen.getByRole('button', { name: 'Todas' })
    expect(todas).toHaveAttribute('aria-pressed', 'true')
    await user.click(todas)

    await waitFor(() => expect(mocks.getRequests).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Servicio profesional')).toBeInTheDocument()
    expect(screen.queryByText('Cargando solicitudes…')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actualizar' })).not.toBeDisabled()
    expect(mocks.getRequests).toHaveBeenCalledTimes(2)
  })

  it('retoma un pago pendiente y puede enviar la solicitud desde el seguimiento', async () => {
    const user = userEvent.setup()
    const pending: MarketplacePaymentStatusResponse = {
      solicitud_id: 'legacy-1', solicitud_estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2099-11-08T10:10:00Z', hold_vigente: true, simulacion_permitida: true,
      pago: {
        id: 'payment-1', estado: 'PENDIENTE', monto: '45.00', moneda: 'USD',
        comision_porcentaje: '0.00', comision: '0.00', neto_profesional: '45.00',
        proveedor: 'SAFE_MOCK', fecha_intento: '2026-11-08T10:00:00Z',
        fecha_confirmacion: null, contacto_liberado_at: null,
      },
    }
    const sent: MarketplacePaymentStatusResponse = {
      ...pending,
      solicitud_estado: 'ENVIADA',
      pago: { ...pending.pago!, estado: 'APROBADO', fecha_confirmacion: '2026-11-08T10:01:00Z' },
    }
    Object.assign(request, {
      estado: 'PENDIENTE_PAGO', hold_expira_at: pending.hold_expira_at, hold_vigente: true,
      pago: pending.pago,
    })
    mocks.createCheckout.mockRejectedValueOnce(new ApiRequestError(
      'Ya hay un pago pendiente.', 'MARKETPLACE_PAYMENT_ALREADY_PENDING', 409,
    ))
    mocks.getPaymentStatus.mockResolvedValueOnce(pending)
    mocks.simulatePayment.mockImplementationOnce(async () => {
      Object.assign(request, { estado: 'ENVIADA', pago: sent.pago })
      return sent
    })
    renderAt('/app/marketplace/solicitudes/legacy-1')

    await user.click(await screen.findByRole('button', { name: 'Continuar pago' }))
    expect(mocks.createCheckout).toHaveBeenCalledWith('legacy-1', expect.any(String))
    expect(await screen.findByText('Modo de prueba: no se realiza ningún cobro real.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Simular pago aprobado' }))

    expect(mocks.simulatePayment).toHaveBeenCalledWith('payment-1', 'payment.succeeded')
    expect(await screen.findByText('Enviada al profesional')).toBeInTheDocument()
  })

  it('enlaza a métodos de pago cuando falta el método predeterminado', async () => {
    const user = userEvent.setup()
    Object.assign(request, {
      estado: 'PENDIENTE_PAGO', hold_expira_at: '2099-11-08T10:10:00Z', hold_vigente: true, pago: null,
    })
    mocks.createCheckout.mockRejectedValueOnce(new ApiRequestError(
      'Agrega un método de pago vigente y predeterminado.', 'PAYMENT_METHOD_REQUIRED', 409,
    ))
    mocks.getPaymentStatus.mockResolvedValueOnce({
      solicitud_id: 'legacy-1', solicitud_estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2099-11-08T10:10:00Z', hold_vigente: true, simulacion_permitida: true, pago: null,
    } satisfies MarketplacePaymentStatusResponse)
    renderAt('/app/marketplace/solicitudes/legacy-1')

    await user.click(await screen.findByRole('button', { name: 'Continuar pago' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Agrega un método de pago vigente y predeterminado.')
    expect(screen.getByRole('link', { name: 'Administrar métodos de pago' })).toHaveAttribute('href', '/app/plan/metodos-pago')
  })

  it('permite reintentar un pago rechazado mientras la retención siga vigente', async () => {
    const user = userEvent.setup()
    const pending: MarketplacePaymentStatusResponse = {
      solicitud_id: 'legacy-1', solicitud_estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2099-11-08T10:10:00Z', hold_vigente: true, simulacion_permitida: true,
      pago: {
        id: 'payment-2', estado: 'PENDIENTE', monto: '45.00', moneda: 'USD',
        comision_porcentaje: '0.00', comision: '0.00', neto_profesional: '45.00',
        proveedor: 'SAFE_MOCK', fecha_intento: '2026-11-08T10:00:00Z',
        fecha_confirmacion: null, contacto_liberado_at: null,
      },
    }
    Object.assign(request, {
      estado: 'PENDIENTE_PAGO', hold_expira_at: pending.hold_expira_at, hold_vigente: true,
      pago: { ...pending.pago!, estado: 'RECHAZADO' },
    })
    mocks.createCheckout.mockResolvedValueOnce(pending)
    renderAt('/app/marketplace/solicitudes/legacy-1')

    await user.click(await screen.findByRole('button', { name: 'Reintentar pago' }))

    expect(mocks.createCheckout).toHaveBeenCalledWith('legacy-1', expect.any(String))
    expect(await screen.findByRole('button', { name: 'Simular pago aprobado' })).toBeInTheDocument()
  })
})
