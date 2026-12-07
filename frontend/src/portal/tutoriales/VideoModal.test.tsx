import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { VideoTutorial } from '@/portal/types'
import { VideoModal } from './VideoModal'

const tutorial: VideoTutorial = {
  id: 'tutorial-1',
  titulo: 'Primeros pasos',
  categoria: 'Inicio',
  duracion: '2:00',
  descripcion: 'Descripción',
  audiencia: 'EMPRESA',
  url_video: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  recurso_disponible: true,
}

describe('VideoModal', () => {
  it('embeds official video providers and keeps a direct link available', () => {
    render(<VideoModal tutorial={tutorial} onCerrar={vi.fn()} />)

    expect(screen.getByTitle('Video de YouTube: Primeros pasos')).toHaveAttribute(
      'src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )
    expect(screen.getByRole('link', { name: 'Abrir en YouTube' })).toHaveAttribute('target', '_blank')
  })

  it('offers an external fallback for a public link the native player cannot handle', () => {
    render(<VideoModal tutorial={{ ...tutorial, url_video: 'https://media.example.test/course' }} onCerrar={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('no se puede reproducir aquí')
    expect(screen.getByRole('link', { name: 'Abrir video en otra pestaña' })).toHaveAttribute(
      'href', 'https://media.example.test/course',
    )
  })

  it('keeps an external link after a direct video fails to load', () => {
    render(<VideoModal tutorial={{ ...tutorial, url_video: 'https://media.example.test/course.mp4' }} onCerrar={vi.fn()} />)
    fireEvent.error(screen.getByLabelText('Reproductor de video'))

    expect(screen.getByRole('status')).toHaveTextContent('No pudimos reproducir este video')
    expect(screen.getByRole('link', { name: 'Abrir video en otra pestaña' })).toHaveAttribute(
      'href', 'https://media.example.test/course.mp4',
    )
  })
})

describe('VideoModal keyboard access', () => {
  it('keeps the native video controls reachable with the keyboard inside the dialog', () => {
    render(<VideoModal tutorial={{ ...tutorial, url_video: 'https://media.example.test/course.mp4' }} onCerrar={vi.fn()} />)
    const close = screen.getByRole('button', { name: /Cerrar/ })
    const video = screen.getByLabelText('Reproductor de video')

    // jsdom no enfoca <video>; el navegador sí cuando tiene controles. Basta con ver a quién
    // apunta la trampa de foco.
    const focusVideo = vi.spyOn(video, 'focus')
    close.focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })

    expect(focusVideo).toHaveBeenCalled()
  })
})
