import { useEffect, useState } from 'react'

const MAX_TIMEOUT_MS = 2_147_000_000

export function useAppointmentCompletion(endsAt: string | null): boolean {
  const endTime = endsAt ? Date.parse(endsAt) : Number.NaN
  const [currentTime, setCurrentTime] = useState<number | null>(null)

  useEffect(() => {
    if (!Number.isFinite(endTime)) return

    let timer: number | undefined
    const refresh = () => {
      const now = Date.now()
      setCurrentTime(now)
      const remaining = endTime - now
      if (remaining > 0) timer = window.setTimeout(refresh, Math.min(remaining, MAX_TIMEOUT_MS))
    }

    timer = window.setTimeout(refresh, 0)
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [endTime])

  return Number.isFinite(endTime) && currentTime !== null && endTime <= currentTime
}
