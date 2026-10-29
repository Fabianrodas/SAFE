import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CollaboratorTutorialsScreen } from './CollaboratorTutorialsScreen'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const tutorials = [
  {
    id: 'tutorial-request', titulo: 'Gestiona solicitudes', descripcion: 'Acepta una cita',
    categoria: 'Solicitudes y citas', url_video: null, url_miniatura: null, duracion_segundos: 90,
    orden_visualizacion: 1, published_at: null, estado: 'PUBLICADO',
    audiencia: 'COLABORADOR', recurso_disponible: false,
  },
  {
    id: 'tutorial-profile', titulo: 'Completa el perfil', descripcion: 'Edita tus servicios',
    categoria: 'Perfil profesional', url_video: 'https://media.example/profile.mp4',
    url_miniatura: null, duracion_segundos: 65, orden_visualizacion: 2,
    published_at: null, estado: 'PUBLICADO', audiencia: 'TODOS', recurso_disponible: true,
  },
]

describe('CollaboratorTutorialsScreen', () => {
  it('loads the server catalog, preserves filters and handles a published tutorial without media', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(tutorials), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    render(<CollaboratorTutorialsScreen />)

    expect(await screen.findByRole('button', { name: /Gestiona solicitudes/ })).toBeInTheDocument()
    expect(screen.getByText(/paso a paso para aprovechar al máximo tus herramientas como profesional/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gestiona solicitudes/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Completa el perfil/ })).toBeInTheDocument()
    const request = fetchMock.mock.calls[0]?.[0] as Request
    expect(new URL(request.url).pathname).toBe('/api/v1/collaborators/me/tutorials')
    expect(request.credentials).toBe('include')

    fireEvent.click(screen.getByRole('button', { name: /^Solicitudes y citas$/ }))
    fireEvent.click(screen.getByRole('button', { name: /Gestiona solicitudes/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('no tiene un video disponible')
  })

  it('shows a recoverable error and retries the audience-specific catalog', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    render(<CollaboratorTutorialsScreen />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los tutoriales')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('No encontramos tutoriales con esos filtros.')).toBeInTheDocument()
  })
})
