import { useCallback, useEffect, useState } from 'react'
import { getMySubscription, type MySubscription } from '@/api/public'

let subscriptionRequest: Promise<MySubscription> | null = null

function loadSubscription(): Promise<MySubscription> {
  if (!subscriptionRequest) {
    subscriptionRequest = getMySubscription().finally(() => { subscriptionRequest = null })
  }
  return subscriptionRequest
}

export function useMySubscription() {
  const [subscription, setSubscription] = useState<MySubscription | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const reload = useCallback(async () => {
    try {
      setSubscription(await loadSubscription())
      setError(false)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    loadSubscription().then((current) => {
      if (active) setSubscription(current)
    }).catch(() => {
      if (active) setError(true)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  return { subscription, loading, error, reload, setSubscription }
}
