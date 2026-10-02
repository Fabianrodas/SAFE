import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PostulacionPage } from './PostulacionPage'

const { submitProfessionalApplication } = vi.hoisted(() => ({
  submitProfessionalApplication: vi.fn(),
}))

vi.mock('@/api/public', () => ({ ApiRequestError: Error, submitProfessionalApplication }))

describe('PostulacionPage', () => {
  beforeEach(() => {
    submitProfessionalApplication.mockReset()
  })

  it('keeps form values and uploaded files between steps, shows recoverable errors, and submits once accepted', async () => {
    const user = userEvent.setup()
    submitProfessionalApplication
      .mockRejectedValueOnce(new Error('Intenta nuevamente más tarde.'))
      .mockResolvedValueOnce({ id: 'application-1', estado: 'PENDIENTE', created_at: '2026-10-01T10:00:00Z' })
    render(<PostulacionPage />)

    // Exercise normal typing and paste without spending a timer/render per character
    // on every field; this test verifies the complete wizard state and retry.
    const paste = async (label: string, value: string) => {
      await user.click(screen.getByLabelText(label))
      await user.paste(value)
    }

    await user.type(screen.getByLabelText('Nombres'), 'Ada')
    await user.type(screen.getByLabelText('Apellidos'), 'Lovelace')
    await paste('Correo electrónico', 'ada@example.com')
    await paste('Teléfono', '+593999111222')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await paste('Especialidad principal', 'Tributación')
    const cv = new File(['%PDF-1.7\n%%EOF'], 'cv.pdf', { type: 'application/pdf' })
    const credential = new File(['credential'], 'credential.pdf', { type: 'application/pdf' })
    const photo = new File(['photo'], 'profile.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Hoja de vida (PDF)'), { target: { files: [cv] } })
    fireEvent.change(screen.getByLabelText('Credencial profesional'), { target: { files: [credential] } })
    fireEvent.change(screen.getByLabelText('Foto de perfil'), { target: { files: [photo] } })
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await paste('Descripción profesional', 'Asesoría a empresas.')
    await user.click(screen.getByRole('button', { name: 'Revisar y enviar' }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Enviar postulación' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Intenta nuevamente más tarde.')
    expect(screen.queryByLabelText('Nombres')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enviar postulación' }))

    await waitFor(() => expect(submitProfessionalApplication).toHaveBeenCalledTimes(2))
    expect(submitProfessionalApplication.mock.calls[1][0]).toMatchObject({
      nombres: 'Ada',
      apellidos: 'Lovelace',
      correo: 'ada@example.com',
      telefono: '+593999111222',
      area_especializacion: 'Contabilidad y tributación',
      especialidad_principal: 'Tributación',
      descripcion_profesional: 'Asesoría a empresas.',
      modalidad_atencion: 'AMBAS',
      acepta_validacion: true,
      acepta_terminos: true,
    })
    expect(submitProfessionalApplication.mock.calls[1][1]).toEqual({
      cv,
      credencial: credential,
      foto: photo,
    })
    expect(await screen.findByRole('heading', { name: '¡Postulación enviada!' })).toBeInTheDocument()
  })
  it('rejects unsupported extensions and clears the error after a valid replacement', async () => {
    const user = userEvent.setup()
    render(<PostulacionPage />)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    fireEvent.change(document.getElementById('cv')!, {
      target: { files: [new File(['resume'], 'resume.docx')] },
    })
    fireEvent.change(document.getElementById('credencial')!, {
      target: { files: [new File(['credential'], 'credential.exe')] },
    })
    fireEvent.change(document.getElementById('foto')!, {
      target: { files: [new File(['photo'], 'profile.pdf')] },
    })
    expect(screen.getAllByRole('alert')).toHaveLength(3)
    expect(document.getElementById('cv-error')).toHaveTextContent('El archivo debe ser PDF.')
    expect(document.getElementById('credencial-error')).toHaveTextContent('El archivo debe ser PDF, JPG o PNG.')
    expect(document.getElementById('foto-error')).toHaveTextContent('El archivo debe ser JPG o PNG.')

    fireEvent.change(document.getElementById('cv')!, {
      target: { files: [new File(['%PDF'], 'resume.PDF')] },
    })
    fireEvent.change(document.getElementById('credencial')!, {
      target: { files: [new File(['credential'], 'credential.JPG')] },
    })
    fireEvent.change(document.getElementById('foto')!, {
      target: { files: [new File(['photo'], 'profile.PNG')] },
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('resume.PDF')).toBeInTheDocument()
    expect(screen.getByText('credential.JPG')).toBeInTheDocument()
    expect(screen.getByText('profile.PNG')).toBeInTheDocument()
  })

  it('rejects files above the independent CV, credential, and photo size limits', async () => {
    const user = userEvent.setup()
    render(<PostulacionPage />)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    const megabyte = 1024 * 1024
    const oversizeFiles = [
      ['cv', 'large-cv.pdf', 10 * megabyte + 1],
      ['credencial', 'large-credential.pdf', 10 * megabyte + 1],
      ['foto', 'large-photo.png', 5 * megabyte + 1],
    ] as const
    for (const [field, name, size] of oversizeFiles) {
      fireEvent.change(document.getElementById(field)!, {
        target: { files: [new File([new Uint8Array(size)], name)] },
      })
    }

    const errors = screen.getAllByRole('alert')
    expect(errors).toHaveLength(3)
    expect(document.getElementById('cv-error')).toHaveTextContent('10 MB')
    expect(document.getElementById('credencial-error')).toHaveTextContent('10 MB')
    expect(document.getElementById('foto-error')).toHaveTextContent('5 MB')
    expect(screen.queryByText('large-cv.pdf')).not.toBeInTheDocument()
    expect(screen.queryByText('large-credential.pdf')).not.toBeInTheDocument()
    expect(screen.queryByText('large-photo.png')).not.toBeInTheDocument()
  })

  it('accepts files exactly at each size limit', async () => {
    const user = userEvent.setup()
    render(<PostulacionPage />)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    const megabyte = 1024 * 1024
    const boundaryFiles = [
      ['cv', 'boundary-cv.pdf', 10 * megabyte],
      ['credencial', 'boundary-credential.pdf', 10 * megabyte],
      ['foto', 'boundary-photo.png', 5 * megabyte],
    ] as const
    for (const [field, name, size] of boundaryFiles) {
      fireEvent.change(document.getElementById(field)!, {
        target: { files: [new File([new Uint8Array(size)], name)] },
      })
    }

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('boundary-cv.pdf')).toBeInTheDocument()
    expect(screen.getByText('boundary-credential.pdf')).toBeInTheDocument()
    expect(screen.getByText('boundary-photo.png')).toBeInTheDocument()
  })

  it('requires the CV before sending and returns to its upload step', async () => {
    const user = userEvent.setup()
    render(<PostulacionPage />)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Revisar y enviar' }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Enviar/ }))

    expect(screen.getByRole('alert')).toHaveTextContent(/Adjunta tu hoja de vida en PDF/)
    expect(screen.getByLabelText(/Hoja de vida/)).toBeInTheDocument()
    expect(submitProfessionalApplication).not.toHaveBeenCalled()

    fireEvent.change(document.getElementById('cv')!, {
      target: { files: [new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })] },
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Revisar y enviar' }))
    await user.click(screen.getByRole('button', { name: /Enviar/ }))

    expect(await screen.findByRole('heading', { name: '¡Postulación enviada!' })).toBeInTheDocument()
    expect(submitProfessionalApplication).toHaveBeenCalledTimes(1)
  })
})
