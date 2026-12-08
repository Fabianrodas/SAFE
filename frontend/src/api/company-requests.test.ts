import { describe, expect, it, vi } from 'vitest'
import { createCompanyRequests } from './company-requests'

describe('consultas en curso por empresa', () => {
  it('comparte solo las consultas pendientes que pertenecen a la misma empresa y recurso', async () => {
    const cache = createCompanyRequests<string>()
    const readA = vi.fn().mockResolvedValue('A')
    const readB = vi.fn().mockResolvedValue('B')

    const first = cache.read('empresa-a', 'historial:1', readA)
    const duplicate = cache.read('empresa-a', 'historial:1', readA)
    const other = cache.read('empresa-b', 'historial:1', readB)

    expect(duplicate).toBe(first)
    await expect(other).resolves.toBe('B')
    await expect(first).resolves.toBe('A')
    expect(readA).toHaveBeenCalledTimes(1)
    expect(readB).toHaveBeenCalledTimes(1)
  })

  it('invalida una empresa sin quitar la petición pendiente de otra', async () => {
    const cache = createCompanyRequests<string>()
    let finishOld!: (value: string) => void
    const old = cache.read('empresa-a', 'historial:1', () => new Promise(resolve => { finishOld = resolve }))
    const other = cache.read('empresa-b', 'historial:1', async () => 'B')
    cache.invalidate('empresa-a')
    let finishNew!: (value: string) => void
    const updated = cache.read('empresa-a', 'historial:1', () => new Promise(resolve => { finishNew = resolve }))

    expect(cache.read('empresa-b', 'historial:1', async () => 'duplicado')).toBe(other)
    finishOld('anterior')
    await expect(old).resolves.toBe('anterior')
    expect(cache.read('empresa-a', 'historial:1', async () => 'duplicado')).toBe(updated)
    finishNew('actual')
    await expect(updated).resolves.toBe('actual')
  })

  it('permite reintentar después de un error', async () => {
    const cache = createCompanyRequests<string>()
    await expect(cache.read('empresa', 'historial:1', async () => { throw new Error('sin conexión') })).rejects.toThrow('sin conexión')
    await expect(cache.read('empresa', 'historial:1', async () => 'listo')).resolves.toBe('listo')
  })
})
