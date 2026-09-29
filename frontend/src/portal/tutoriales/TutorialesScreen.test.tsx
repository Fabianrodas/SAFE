import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getMyTutorials } from '@/api/public'
import { TutorialesScreen } from './TutorialesScreen'

vi.mock('@/api/public', () => ({ getMyTutorials: vi.fn() }))

afterEach(() => vi.clearAllMocks())

describe('TutorialesScreen', () => {
  it('shows the backend catalog and keeps search and category filters', async () => {
    vi.mocked(getMyTutorials).mockResolvedValue([
      {
        id: 'one', titulo: 'Carga financiera', descripcion: 'Registra saldos', categoria: 'Finanzas',
        url_video: null, url_miniatura: null, duracion_segundos: 90, orden_visualizacion: 1,
        published_at: null, estado: 'PUBLICADO', audiencia: 'EMPRESA', recurso_disponible: false,
      },
      {
        id: 'two', titulo: 'Calendario tributario', descripcion: 'Obligaciones anuales', categoria: 'Tributario',
        url_video: 'https://media.example/annual.mp4', url_miniatura: null, duracion_segundos: 65,
        orden_visualizacion: 2, published_at: null, estado: 'PUBLICADO', audiencia: 'EMPRESA', recurso_disponible: true,
      },
    ])

    render(<TutorialesScreen />)
    expect(await screen.findByRole('heading', { name: 'Video tutoriales' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Carga financiera/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Calendario tributario/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Finanzas$/ }))
    expect(screen.getByRole('button', { name: /Carga financiera/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Calendario tributario/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Todos$/ }))

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar tutoriales' }), { target: { value: 'anuales' } })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Carga financiera/ })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Calendario tributario/ })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar tutoriales' }), { target: { value: '' } })
    fireEvent.click(await screen.findByRole('button', { name: /Carga financiera/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('no tiene un video disponible')
  })

  it('offers retry after a catalog failure and does not display the static mock catalog', async () => {
    vi.mocked(getMyTutorials).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
    render(<TutorialesScreen />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los tutoriales')
    expect(screen.queryByText('Crea tu cuenta y registra tu empresa')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.getByText('No encontramos tutoriales con esos filtros.')).toBeInTheDocument())
    expect(getMyTutorials).toHaveBeenCalledTimes(2)
  })
})
