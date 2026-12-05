import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CvSeccion } from './CvSeccion'
import { FotoPerfilSeccion } from './FotoPerfilSeccion'

describe('documentos del perfil aprobado', () => {
  it('no presenta acciones que no pueden reemplazar el CV guardado', () => {
    render(<CvSeccion presente />)

    expect(screen.getByText(/se conserva de forma privada/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /reemplazar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /cargar/i })).not.toBeInTheDocument()
  })

  it('explica que la edición segura de la foto aún no está habilitada', () => {
    render(<FotoPerfilSeccion iniciales="AL" />)

    expect(screen.getByText(/gestión segura de imágenes aún no está habilitada/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /subir foto|cambiar foto/i })).not.toBeInTheDocument()
  })
})
