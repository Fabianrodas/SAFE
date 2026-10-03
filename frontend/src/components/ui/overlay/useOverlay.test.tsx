import { useState, type ReactNode } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useOverlay } from './useOverlay'

function Overlay({ label, onClose, children }: { label: string; onClose: () => void; children?: ReactNode }) {
  const { dialogRef, titleRef } = useOverlay(true, onClose)
  return (
    <div ref={dialogRef} role="dialog" aria-label={label}>
      <h2 ref={titleRef} tabIndex={-1}>{label}</h2>
      <button type="button">{label} primero</button>
      <button type="button" aria-hidden="true">{label} oculto</button>
      <button type="button">{label} último</button>
      {children}
    </div>
  )
}

function Harness({ onCloseOuter = vi.fn(), onCloseInner = vi.fn() }) {
  const [outer, setOuter] = useState(false)
  const [inner, setInner] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOuter(true)}>abrir</button>
      {outer && (
        <Overlay label="externo" onClose={() => { onCloseOuter(); setOuter(false) }}>
          <button type="button" onClick={() => setInner(true)}>abrir interno</button>
          {inner && <Overlay label="interno" onClose={() => { onCloseInner(); setInner(false) }} />}
        </Overlay>
      )}
    </>
  )
}

describe('useOverlay', () => {
  it('enfoca el título al abrir y devuelve el foco al disparador al cerrar', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'abrir' })
    await user.click(trigger)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'externo' })).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('cicla Tab dentro del overlay e ignora elementos aria-hidden', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'abrir' }))
    // Esperar el foco inicial (requestAnimationFrame) para que no pise el foco manual.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'externo' })).toHaveFocus())
    const abrirInterno = screen.getByRole('button', { name: 'abrir interno' })
    abrirInterno.focus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'externo primero' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(abrirInterno).toHaveFocus()
  })

  it('con overlays anidados, Escape cierra solo el superior y el scroll sigue bloqueado', async () => {
    const user = userEvent.setup()
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(<Harness onCloseOuter={onCloseOuter} onCloseInner={onCloseInner} />)
    await user.click(screen.getByRole('button', { name: 'abrir' }))
    await user.click(screen.getByRole('button', { name: 'abrir interno' }))
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    expect(onCloseInner).toHaveBeenCalledTimes(1)
    expect(onCloseOuter).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'externo' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    expect(onCloseOuter).toHaveBeenCalledTimes(1)
    expect(document.body.style.overflow).toBe('')
  })

  it('no hace nada mientras open es false', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    function Cerrado() {
      const { dialogRef } = useOverlay(false, onClose)
      return <div ref={dialogRef} />
    }
    render(<Cerrado />)
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.style.overflow).toBe('')
  })
})
