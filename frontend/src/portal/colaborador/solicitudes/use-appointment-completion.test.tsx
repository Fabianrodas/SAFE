import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppointmentCompletion } from './use-appointment-completion'

describe('useAppointmentCompletion', () => {
  afterEach(() => vi.useRealTimers())

  it('enables completion when the appointment ends while the detail stays open', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2032-06-01T10:00:00.000Z'))
    const { result } = renderHook(() => useAppointmentCompletion('2032-06-01T10:01:00.000Z'))

    await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(result.current).toBe(false)

    await act(async () => vi.advanceTimersByTimeAsync(60_000))
    expect(result.current).toBe(true)
  })

  it('keeps completion unavailable without a valid appointment end time', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2032-06-01T10:00:00.000Z'))
    const { result } = renderHook(() => useAppointmentCompletion('invalid'))

    await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(result.current).toBe(false)
  })
})
