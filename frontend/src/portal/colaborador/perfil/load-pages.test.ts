import { describe, expect, it, vi } from 'vitest'
import { loadPagesInBatches } from './load-pages'

describe('loadPagesInBatches', () => {
  it('limits each wave to three requests and returns rows in page order', async () => {
    const started: number[] = []
    const resolvers = new Map<number, (value: string) => void>()
    const load = vi.fn((page: number) => {
      started.push(page)
      return new Promise<string>((resolve) => resolvers.set(page, resolve))
    })

    const result = loadPagesInBatches([2, 3, 4, 5], load, () => true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toEqual([2, 3, 4])

    resolvers.get(4)?.('page 4')
    resolvers.get(3)?.('page 3')
    resolvers.get(2)?.('page 2')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toEqual([2, 3, 4, 5])
    resolvers.get(5)?.('page 5')

    await expect(result).resolves.toEqual(['page 2', 'page 3', 'page 4', 'page 5'])
    expect(load).toHaveBeenCalledTimes(4)
  })

  it('does not start another wave after the owning view becomes stale', async () => {
    const load = vi.fn(async (page: number) => `page ${page}`)

    await expect(loadPagesInBatches([2, 3, 4, 5], load, () => false)).resolves.toEqual([])
    expect(load).not.toHaveBeenCalled()
  })
})
