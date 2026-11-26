import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IdentidadColaborador } from './IdentidadColaborador'

const perfil = vi.hoisted(() => ({
  estado: { profile: null as null | { nombres: string; apellidos: string; profesion: string }, isLoading: false },
}))

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'COLABORADOR', nombres: 'Ana', apellidos: 'Paz', iniciales: 'AP' } }),
}))
vi.mock('@/portal/colaborador/perfil/use-own-collaborator-profile', () => ({
  useOwnCollaboratorProfile: () => perfil.estado,
}))

function renderizar() {
  render(
    <MemoryRouter>
      <IdentidadColaborador />
    </MemoryRouter>,
  )
}

describe('IdentidadColaborador', () => {
  beforeEach(() => {
    perfil.estado = { profile: null, isLoading: false }
  })

  it('muestra nombre y profesión del perfil con enlace a Mi perfil', () => {
    perfil.estado = { profile: { nombres: 'Ana María', apellidos: 'Paz', profesion: 'Contadora pública' }, isLoading: false }
    renderizar()
    const enlace = screen.getByRole('link', { name: 'Tu perfil: Ana María Paz' })
    expect(enlace).toHaveAttribute('href', '/app/perfil')
    expect(screen.getByText('Contadora pública')).toBeInTheDocument()
    expect(screen.queryByText('Perfil Colaborador')).not.toBeInTheDocument()
  })

  it('sin perfil usa el nombre de la cuenta y no muestra un error', () => {
    renderizar()
    expect(screen.getByText('Ana Paz')).toBeInTheDocument()
    expect(screen.getByText('Perfil por completar')).toBeInTheDocument()
  })
})
