import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { ContactoPage } from './ContactoPage'
import { ContactoDraftProvider } from './contactoDraftStore'

const { getCurrentLegalDocuments, submitPublicContactRequest } = vi.hoisted(() => ({
  getCurrentLegalDocuments: vi.fn(),
  submitPublicContactRequest: vi.fn(),
}))
vi.mock('@/api/public', () => ({ getCurrentLegalDocuments, submitPublicContactRequest }))

const legalDocuments = [{
  id: '00000000-0000-4000-8000-000000000002',
  type: 'PRIVACIDAD',
  title: 'Política de Privacidad',
  version: '1.0',
  content: 'Aviso vigente',
  url: '/privacidad',
  published_on: '2026-08-05',
  effective_from: '2026-08-05',
  effective_until: null,
}]

const receipt = {
  solicitud_id: 'contact-request-1',
  estado: 'RECIBIDA',
  recibida_en: '2026-12-05T10:00:00Z',
  correo_notificado: false,
}

describe('ContactoPage', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    getCurrentLegalDocuments.mockReset().mockResolvedValue(legalDocuments)
    submitPublicContactRequest.mockReset().mockResolvedValue(receipt)
  })

  function completarCamposObligatorios() {
    fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'María' } })
    fireEvent.change(screen.getByLabelText('Apellidos'), { target: { value: 'Cedeño' } })
    fireEvent.change(screen.getByLabelText('Nombre de la empresa'), { target: { value: 'Mi Empresa S.A.' } })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'maria@empresa.ec' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /he leído y acepto/i }))
  }

  it('confirma el registro y aclara que no se envió correo automático', async () => {
    render(<ContactoDraftProvider><ContactoPage /></ContactoDraftProvider>)
    await screen.findByLabelText('Correo electrónico')
    completarCamposObligatorios()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/recibimos tu consulta/i)
    expect(screen.getByRole('status')).toHaveTextContent('contact-request-1')
    expect(screen.getByRole('status')).toHaveTextContent(/no se envió un correo automático/i)
    expect(submitPublicContactRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        nombres: 'María',
        correo: 'maria@empresa.ec',
        documento_privacidad_id: legalDocuments[0].id,
        consentimiento_privacidad: true,
      }),
      expect.any(String),
    )
    expect(screen.queryByText('¡Mensaje enviado!')).not.toBeInTheDocument()
  })

  it('conserva los campos cuando el servidor no puede guardar la consulta', async () => {
    submitPublicContactRequest.mockRejectedValueOnce(new Error('No pudimos guardar la consulta.'))
    render(<ContactoDraftProvider><ContactoPage /></ContactoDraftProvider>)
    await screen.findByLabelText('Correo electrónico')
    completarCamposObligatorios()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar la consulta.')
    expect(screen.getByLabelText('Nombres')).toHaveValue('María')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('maria@empresa.ec')
    expect(screen.queryByText('¡Mensaje enviado!')).not.toBeInTheDocument()
  })

  it('reutiliza la clave de reintento si el envío falla sin cambiar los datos', async () => {
    submitPublicContactRequest
      .mockRejectedValueOnce(new Error('Conexión interrumpida.'))
      .mockResolvedValueOnce(receipt)
    render(<ContactoDraftProvider><ContactoPage /></ContactoDraftProvider>)
    await screen.findByLabelText('Correo electrónico')
    completarCamposObligatorios()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    await waitFor(() => expect(submitPublicContactRequest).toHaveBeenCalledTimes(2))
    expect(submitPublicContactRequest.mock.calls[0][1]).toBe(submitPublicContactRequest.mock.calls[1][1])
  })

  it('conserva la clave si vuelve de Privacidad después de un fallo', async () => {
    submitPublicContactRequest
      .mockRejectedValueOnce(new Error('Conexión interrumpida.'))
      .mockResolvedValueOnce(receipt)

    function RutasDePrueba() {
      const navigate = useNavigate()
      return (
        <Routes>
          <Route path="/contacto" element={<ContactoPage onIrPrivacidad={() => navigate('/privacidad')} />} />
          <Route path="/privacidad" element={<button onClick={() => navigate('/contacto')}>Volver a contacto</button>} />
        </Routes>
      )
    }

    render(
      <MemoryRouter initialEntries={['/contacto']}>
        <ContactoDraftProvider><RutasDePrueba /></ContactoDraftProvider>
      </MemoryRouter>,
    )
    await screen.findByLabelText('Correo electrónico')
    completarCamposObligatorios()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))
    await screen.findByRole('alert')
    const firstKey = submitPublicContactRequest.mock.calls[0][1]

    fireEvent.click(screen.getByRole('button', { name: 'Política de Privacidad' }))
    fireEvent.click(screen.getByRole('button', { name: 'Volver a contacto' }))
    await screen.findByLabelText('Correo electrónico')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    await waitFor(() => expect(submitPublicContactRequest).toHaveBeenCalledTimes(2))
    expect(submitPublicContactRequest.mock.calls[1][1]).toBe(firstKey)
  })

  it('conserva lo escrito cuando la persona abre y vuelve de Privacidad', () => {
    function RutasDePrueba() {
      const navigate = useNavigate()
      return (
        <Routes>
          <Route path="/contacto" element={<ContactoPage onIrPrivacidad={() => navigate('/privacidad')} />} />
          <Route path="/privacidad" element={<button onClick={() => navigate('/contacto')}>Volver a contacto</button>} />
        </Routes>
      )
    }

    render(
      <MemoryRouter initialEntries={['/contacto']}>
        <ContactoDraftProvider><RutasDePrueba /></ContactoDraftProvider>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'María' } })
    fireEvent.change(screen.getByLabelText('Cuéntanos más (opcional)'), { target: { value: 'Necesito asesoría.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Política de Privacidad' }))
    fireEvent.click(screen.getByRole('button', { name: 'Volver a contacto' }))

    expect(screen.getByLabelText('Nombres')).toHaveValue('María')
    expect(screen.getByLabelText('Cuéntanos más (opcional)')).toHaveValue('Necesito asesoría.')
  })
})
