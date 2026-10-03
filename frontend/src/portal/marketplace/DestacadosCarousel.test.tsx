import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ColaboradorMarketplace } from '@/portal/types'
import { DestacadosCarousel } from './DestacadosCarousel'

vi.mock('./ProfesionalCard', () => ({ ProfesionalCard: () => <div data-testid="tarjeta" /> }))

// Escritorio: se muestran 3 profesionales a la vez.
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 1024px)' || query === '(min-width: 768px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

const profesionales = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }) as unknown as ColaboradorMarketplace)

describe('DestacadosCarousel', () => {
  it('fija el índice en el nuevo máximo cuando hay menos profesionales', () => {
    const { rerender } = render(<DestacadosCarousel profesionales={profesionales(6)} especialidades={[]} onVerPerfil={vi.fn()} />)
    const siguiente = screen.getByRole('button', { name: 'Mostrar profesionales destacados siguientes' })
    fireEvent.click(siguiente)
    fireEvent.click(siguiente)
    fireEvent.click(siguiente)
    expect(screen.getByText('Mostrando profesionales 4 a 6 de 6')).toBeInTheDocument()

    rerender(<DestacadosCarousel profesionales={profesionales(4)} especialidades={[]} onVerPerfil={vi.fn()} />)
    expect(screen.getByText('Mostrando profesionales 2 a 4 de 4')).toBeInTheDocument()

    // El índice quedó fijado: al volver a haber 6, no regresa a la posición anterior.
    rerender(<DestacadosCarousel profesionales={profesionales(6)} especialidades={[]} onVerPerfil={vi.fn()} />)
    expect(screen.getByText('Mostrando profesionales 2 a 4 de 6')).toBeInTheDocument()
  })
})
