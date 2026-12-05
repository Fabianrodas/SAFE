import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DisponibilidadSolicitudesSeccion } from './DisponibilidadSolicitudesSeccion'

describe('disponibilidad posterior a la postulación', () => {
  it('aclara que los horarios enviados no activan solicitudes por sí solos', () => {
    render(<DisponibilidadSolicitudesSeccion estado="NO_DISPONIBLE" onToggle={vi.fn()} />)

    expect(screen.getByText(/se conservan como referencia, pero aún no están cargados aquí/i)).toBeInTheDocument()
    expect(screen.getByText(/la postulación no activa solicitudes automáticamente/i)).toBeInTheDocument()
  })
})
