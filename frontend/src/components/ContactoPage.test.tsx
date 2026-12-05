import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { ContactoPage } from './ContactoPage'
import { ContactoDraftProvider } from './contactoDraftStore'

describe('ContactoPage', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
  })

  it('no confirma una consulta que el servidor aún no recibe ni guarda', () => {
    render(<ContactoDraftProvider><ContactoPage /></ContactoDraftProvider>)
    const form = screen.getByRole('button', { name: 'Enviar mensaje' }).closest('form')

    fireEvent.submit(form!)

    expect(screen.getByRole('alert')).toHaveTextContent(/no se envió ni se guardó/i)
    expect(screen.queryByText('¡Mensaje enviado!')).not.toBeInTheDocument()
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
