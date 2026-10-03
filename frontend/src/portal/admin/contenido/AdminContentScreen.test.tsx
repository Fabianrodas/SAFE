import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import { AdminContentScreen } from './AdminContentScreen'

function renderScreen() {
  return render(<AdminDataProvider><MemoryRouter><AdminContentScreen /></MemoryRouter></AdminDataProvider>)
}

describe('AdminContentScreen', () => {
  it('keeps communications and email templates in read-only reference mode under D04', async () => {
    const user = userEvent.setup()
    renderScreen()

    expect(screen.getByText(/solo lectura/i)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Ver Mantenimiento programado del sistema' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Crear comunicación' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Mantenimiento programado del sistema' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar Mantenimiento programado del sistema' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Plantillas/ }))
    expect(screen.queryByRole('button', { name: 'Nueva plantilla' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument()
  })
})
