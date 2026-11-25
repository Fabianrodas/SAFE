import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ColaboradorMarketplace } from '@/portal/types'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

import { PerfilProfesionalContenido } from './PerfilProfesionalContenido'
import { ProfesionalCard } from './ProfesionalCard'

const profile = {
  id: 'collaborator-1',
  nombres: 'Ana',
  apellidos: 'Paz',
  areaEspecializacion: 'Finanzas',
  profesion: 'Contadora',
  trabajoActual: 'Independiente',
  numeroLicencia: 'LIC-PRIVATE',
  entidadEmisora: 'Colegio privado',
  descripcionProfesional: 'Experiencia financiera.',
  modalidadAtencion: 'VIRTUAL',
  paisAtencion: 'Ecuador',
  ciudadAtencion: 'Quito',
  zonaHoraria: 'America/Guayaquil',
  tarifaReferencial: 40,
  aniosExperiencia: 8,
  cvVisible: true,
  cvPresente: true,
  credencialPresente: true,
  estadoDisponibilidad: 'DISPONIBLE',
  visibleMarketplace: true,
  estado: 'ACTIVO',
  especialidadIds: [],
  especialidadPrincipalId: '',
  calificacionPromedio: 0,
  cantidadResenas: 0,
  cvUrl: 'applications/private-cv-key',
  archivoCredencialUrl: 'applications/private-credential-key',
  especialidades: [],
} satisfies ColaboradorMarketplace

describe('PerfilProfesionalContenido privacy projection', () => {
  it('does not link private storage locators or include credential and license data in the public preview', () => {
    render(
      <PerfilProfesionalContenido
        profesional={profile}
        servicios={[]}
        horarios={[]}
        resenas={[]}
        modo="vista-previa"
      />,
    )

    expect(screen.getByText(/enlace no disponible en esta vista/i)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /applications/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Credencial profesional')).not.toBeInTheDocument()
    expect(screen.queryByText('LIC-PRIVATE')).not.toBeInTheDocument()
    expect(screen.queryByText('Colegio privado')).not.toBeInTheDocument()
  })

  it('uses the singular label when the professional has one review', () => {
    render(
      <PerfilProfesionalContenido
        profesional={{ ...profile, calificacionPromedio: 4, cantidadResenas: 1 }}
        servicios={[]}
        horarios={[]}
        resenas={[]}
        modo="vista-previa"
      />,
    )

    expect(screen.getAllByText('4.0 (1 reseña)')).toHaveLength(2)
  })

  it('uses the singular review label on the marketplace card', () => {
    render(
      <ProfesionalCard
        profesional={{ ...profile, calificacionPromedio: 4, cantidadResenas: 1 }}
        especialidades={[]}
        onVerPerfil={vi.fn()}
      />,
    )

    expect(screen.getByText('4.0 (1 reseña)')).toBeInTheDocument()
  })

  it('shows missing experience as unspecified in the public profile', () => {
    render(
      <PerfilProfesionalContenido
        profesional={{ ...profile, aniosExperiencia: null }}
        servicios={[]}
        horarios={[]}
        resenas={[]}
        modo="vista-previa"
      />,
    )

    const experienceLabel = screen.getByText('Experiencia', { exact: true })
    expect(experienceLabel.parentElement?.textContent).toContain('No indicada')
  })

  it('shows missing experience as unspecified on the marketplace card', () => {
    render(
      <ProfesionalCard
        profesional={{ ...profile, aniosExperiencia: null }}
        especialidades={[]}
        onVerPerfil={vi.fn()}
      />,
    )

    expect(screen.getByText('Experiencia no indicada')).toBeInTheDocument()
  })
})
