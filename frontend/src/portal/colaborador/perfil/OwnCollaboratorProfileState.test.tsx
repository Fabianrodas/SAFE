import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { OwnCollaboratorProfileState } from './OwnCollaboratorProfileState'

describe('OwnCollaboratorProfileState', () => {
  it('sin perfil conserva el título de la página y muestra la guía, sin Reintentar', () => {
    render(
      <MemoryRouter>
        <OwnCollaboratorProfileState
          loading={false}
          error="El perfil de colaborador no está disponible para esta cuenta."
          onRetry={vi.fn()}
          sinPerfil
          titulo="Mi perfil profesional"
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Mi perfil profesional' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mi postulación' })).toHaveAttribute('href', '/postulacion')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
  })

  it('con un error recuperable mantiene Reintentar', () => {
    render(<OwnCollaboratorProfileState loading={false} error="Servicio no disponible." onRetry={vi.fn()} titulo="Mi perfil profesional" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Servicio no disponible.')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })
})
